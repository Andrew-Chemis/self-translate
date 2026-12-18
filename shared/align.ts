import type { GlossEntry, Span, Timings } from './types.ts'

/** One Polly word mark. start and end are byte offsets into the UTF-8 request text. */
export interface SpeechMark {
  time: number
  start: number
  end: number
  value: string
}

/** A word mark whose offsets are UTF-16 string indexes, ready for slicing the text. */
export interface CharMark {
  timeMs: number
  startChar: number
  endChar: number
}

type LooseEntry = Omit<GlossEntry, 'chunk'> & { chunk?: unknown }

/**
 * Renumbers chunks 0..n-1 in gloss order. Entries sharing a chunk number and sitting next to
 * each other form one chunk; an entry with no usable number is a chunk of its own.
 */
export function normalizeChunks(entries: ReadonlyArray<LooseEntry>): GlossEntry[] {
  let current = -1
  let previous: number | null = null
  return entries.map((e) => {
    const raw =
      typeof e.chunk === 'number' && Number.isInteger(e.chunk) && e.chunk >= 0 ? e.chunk : null
    if (raw === null || raw !== previous) current += 1
    previous = raw
    return { ...e, chunk: current }
  })
}

/** Polly's json output is one object per line; unreadable lines and non-word marks are skipped. */
export function parseSpeechMarks(raw: string): SpeechMark[] {
  const marks: SpeechMark[] = []
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const m = JSON.parse(trimmed) as Record<string, unknown>
      if (
        m.type === 'word' &&
        typeof m.time === 'number' &&
        typeof m.start === 'number' &&
        typeof m.end === 'number'
      ) {
        marks.push({
          time: m.time,
          start: m.start,
          end: m.end,
          value: typeof m.value === 'string' ? m.value : '',
        })
      }
    } catch {
      // a partial last line is dropped
    }
  }
  return marks
}

/** Bytes a code point takes in UTF-8. */
function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1
  if (codePoint < 0x800) return 2
  return codePoint < 0x10000 ? 3 : 4
}

/** For each UTF-8 byte offset (0..byteLength), the UTF-16 index of the character holding it. */
export function byteToCharIndex(text: string): number[] {
  const map: number[] = []
  let index = 0
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    const bytes = utf8Length(cp)
    for (let b = 0; b < bytes; b++) map.push(index)
    index += ch.length
  }
  map.push(index)
  return map
}

export function marksToChars(text: string, marks: ReadonlyArray<SpeechMark>): CharMark[] {
  const map = byteToCharIndex(text)
  const at = (byte: number) => map[Math.min(Math.max(byte, 0), map.length - 1)] as number
  return marks
    .map((m) => ({ timeMs: m.time, startChar: at(m.start), endChar: at(m.end) }))
    .filter((m) => m.endChar > m.startChar)
    .toSorted((a, b) => a.timeMs - b.timeMs)
}

const IGNORED = /[\s\p{P}\p{S}]/u

interface Compact {
  text: string
  /** For each UTF-16 unit of `text`, where its source character starts and ends in the original. */
  from: number[]
  to: number[]
}

/** The text without spaces and punctuation, lower-cased, remembering where each unit came from. */
function compact(text: string): Compact {
  const out: Compact = { text: '', from: [], to: [] }
  let index = 0
  for (const ch of text) {
    const end = index + ch.length
    if (!IGNORED.test(ch)) {
      const lower = ch.toLowerCase()
      out.text += lower
      for (let i = 0; i < lower.length; i++) {
        out.from.push(index)
        out.to.push(end)
      }
    }
    index = end
  }
  return out
}

/** Character range of each gloss word in order, or null when a word cannot be found. */
export function locateWords(
  natural: string,
  gloss: ReadonlyArray<GlossEntry>,
): Array<{ startChar: number; endChar: number } | 'empty'> | null {
  const hay = compact(natural)
  let cursor = 0
  const ranges: Array<{ startChar: number; endChar: number } | 'empty'> = []
  for (const entry of gloss) {
    const needle = compact(entry.word).text
    if (needle === '') {
      ranges.push('empty')
      continue
    }
    const pos = hay.text.indexOf(needle, cursor)
    if (pos < 0) return null
    const last = pos + needle.length - 1
    ranges.push({ startChar: hay.from[pos] as number, endChar: hay.to[last] as number })
    cursor = pos + needle.length
  }
  return ranges
}

/** Each mark runs until the next mark starts; the last runs to the end of the audio. */
function intervals(marks: ReadonlyArray<CharMark>, durationMs: number): number[] {
  return marks.map((m, i) => Math.max(m.timeMs, marks[i + 1]?.timeMs ?? durationMs))
}

function timeAtStart(marks: ReadonlyArray<CharMark>, ends: number[], p: number): number | null {
  const i = marks.findIndex((m) => m.endChar > p)
  const m = marks[i]
  if (!m) return null
  if (p <= m.startChar) return m.timeMs
  return (
    m.timeMs + ((p - m.startChar) / (m.endChar - m.startChar)) * ((ends[i] as number) - m.timeMs)
  )
}

function timeAtEnd(marks: ReadonlyArray<CharMark>, ends: number[], p: number): number | null {
  let i = -1
  for (let k = 0; k < marks.length; k++) if ((marks[k] as CharMark).startChar < p) i = k
  const m = marks[i]
  if (!m) return null
  if (p >= m.endChar) return ends[i] as number
  return (
    m.timeMs + ((p - m.startChar) / (m.endChar - m.startChar)) * ((ends[i] as number) - m.timeMs)
  )
}

function chunkSpans(gloss: ReadonlyArray<GlossEntry>, words: Span[]): Span[] {
  const chunks: Span[] = []
  let previous: number | null = null
  gloss.forEach((g, i) => {
    const w = words[i] as Span
    if (previous === null || g.chunk !== previous) {
      chunks.push({ startMs: w.startMs, endMs: w.endMs })
    } else {
      const c = chunks[chunks.length - 1] as Span
      c.endMs = Math.max(c.endMs, w.endMs)
    }
    previous = g.chunk
  })
  return chunks
}

function monotone(words: Span[]): Span[] {
  let floor = 0
  return words.map((w) => {
    const startMs = Math.max(floor, Math.round(w.startMs))
    const endMs = Math.max(startMs, Math.round(w.endMs))
    floor = startMs
    return { startMs, endMs }
  })
}

/** Spreads the audio over the words in proportion to their length. */
export function estimateTimings(gloss: ReadonlyArray<GlossEntry>, durationMs: number): Timings {
  const weights = gloss.map((g) => Math.max(1, compact(g.word).text.length))
  const total = weights.reduce((a, b) => a + b, 0) || 1
  let at = 0
  const words = weights.map((w) => {
    const startMs = (at / total) * durationMs
    at += w
    return { startMs, endMs: (at / total) * durationMs }
  })
  const fixed = monotone(words)
  return { words: fixed, chunks: chunkSpans(gloss, fixed), estimated: true }
}

/**
 * Per-word and per-chunk spans from Polly's word marks. Marks that split or merge words are
 * handled by placing each word's characters inside the mark intervals. When there are no marks,
 * a word is missing from the text, or the result is unusable, it falls back to an estimate.
 */
export function alignTimings(
  natural: string,
  gloss: ReadonlyArray<GlossEntry>,
  marks: ReadonlyArray<SpeechMark> | null,
  durationMs: number,
): Timings | null {
  if (gloss.length === 0) return null
  const chars = marks ? marksToChars(natural, marks) : []
  const ranges = chars.length > 0 ? locateWords(natural, gloss) : null
  if (!ranges) return estimateTimings(gloss, durationMs)

  const ends = intervals(chars, durationMs)
  const words: Span[] = []
  for (const r of ranges) {
    if (r === 'empty') {
      const at = words[words.length - 1]?.endMs ?? 0
      words.push({ startMs: at, endMs: at })
      continue
    }
    const startMs = timeAtStart(chars, ends, r.startChar)
    const endMs = timeAtEnd(chars, ends, r.endChar)
    if (startMs === null || endMs === null) return estimateTimings(gloss, durationMs)
    words.push({ startMs, endMs })
  }
  const fixed = monotone(words)
  return { words: fixed, chunks: chunkSpans(gloss, fixed), estimated: false }
}

/** Index of the span playing at `ms`, or -1. */
export function spanAt(spans: ReadonlyArray<Span>, ms: number): number {
  return spans.findIndex((s) => ms >= s.startMs && ms < s.endMs)
}
