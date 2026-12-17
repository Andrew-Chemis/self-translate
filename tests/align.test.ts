import { describe, expect, it } from 'vitest'
import {
  alignTimings,
  byteToCharIndex,
  estimateTimings,
  locateWords,
  marksToChars,
  normalizeChunks,
  parseSpeechMarks,
  spanAt,
  type SpeechMark,
} from '../shared/align.ts'
import type { GlossEntry } from '../shared/types.ts'
import { mp3DurationMs } from '../server/services/mp3.ts'

const entry = (word: string, chunk: number): GlossEntry => ({
  word,
  reading: '',
  romaji: '',
  meaning: word,
  chunk,
})

const utf8 = (s: string) => new TextEncoder().encode(s).length

/** Marks as Polly returns them: byte offsets into the UTF-8 text. */
function marksFor(text: string, words: string[], times: number[]): SpeechMark[] {
  let from = 0
  return words.map((w, i) => {
    const at = text.indexOf(w, from)
    from = at + w.length
    return {
      time: times[i] as number,
      start: utf8(text.slice(0, at)),
      end: utf8(text.slice(0, at + w.length)),
      value: w,
    }
  })
}

describe('normalizeChunks', () => {
  const loose = (...chunks: unknown[]) =>
    chunks.map((chunk) => ({ word: 'w', reading: '', romaji: '', meaning: 'm', chunk }))

  it('renumbers adjacent equal chunks densely from 0', () => {
    expect(normalizeChunks(loose(3, 3, 7, 7, 7)).map((g) => g.chunk)).toEqual([0, 0, 1, 1, 1])
  })
  it('makes every entry its own chunk when the numbers are missing or invalid', () => {
    expect(normalizeChunks(loose(undefined, undefined, -1, 1.5, 'x')).map((g) => g.chunk)).toEqual([
      0, 1, 2, 3, 4,
    ])
  })
  it('splits a number that comes back after another chunk', () => {
    expect(normalizeChunks(loose(0, 1, 0)).map((g) => g.chunk)).toEqual([0, 1, 2])
  })
})

describe('parseSpeechMarks', () => {
  it('reads newline-delimited word marks and skips other types and broken lines', () => {
    const raw = [
      '{"time":0,"type":"word","start":0,"end":3,"value":"abc"}',
      '{"time":10,"type":"sentence","start":0,"end":3,"value":"abc"}',
      'not json',
      '',
      '{"time":250,"type":"word","start":4,"end":7,"value":"def"}',
      '{"time":400,"type":"word","sta',
    ].join('\n')
    expect(parseSpeechMarks(raw)).toEqual([
      { time: 0, start: 0, end: 3, value: 'abc' },
      { time: 250, start: 4, end: 7, value: 'def' },
    ])
  })
})

describe('byte offsets', () => {
  it('maps UTF-8 byte offsets to string indexes across 1, 2, 3 and 4 byte characters', () => {
    const text = 'a\u00e9\u3042\u{1f600}b'
    const map = byteToCharIndex(text)
    expect(map[0]).toBe(0)
    expect(map[1]).toBe(1)
    expect(map[3]).toBe(2)
    expect(map[6]).toBe(3)
    expect(map[10]).toBe(5)
    expect(map[11]).toBe(6)
  })

  it('converts Japanese marks, where 1 character is 3 bytes', () => {
    const text = '駅はどこですか？'
    const chars = marksToChars(text, [
      { time: 0, start: 0, end: 3, value: '駅' },
      { time: 300, start: 3, end: 6, value: 'は' },
    ])
    expect(chars).toEqual([
      { timeMs: 0, startChar: 0, endChar: 1 },
      { timeMs: 300, startChar: 1, endChar: 2 },
    ])
    expect(text.slice(chars[1]?.startChar, chars[1]?.endChar)).toBe('は')
  })
})

describe('locateWords', () => {
  it('finds words in order, ignoring punctuation, spaces and case', () => {
    const gloss = [entry('dónde', 0), entry('está', 0), entry('la', 1), entry('estación', 1)]
    const r = locateWords('¿Dónde está la estación?', gloss)
    expect(r).toEqual([
      { startChar: 1, endChar: 6 },
      { startChar: 7, endChar: 11 },
      { startChar: 12, endChar: 14 },
      { startChar: 15, endChar: 23 },
    ])
  })
  it('returns null when a word is not in the text', () => {
    expect(locateWords('hola', [entry('adios', 0)])).toBeNull()
  })
  it('does not reuse text: repeated words match in order', () => {
    const r = locateWords('だめだ', [entry('だ', 0), entry('め', 0), entry('だ', 1)])
    expect(r).toEqual([
      { startChar: 0, endChar: 1 },
      { startChar: 1, endChar: 2 },
      { startChar: 2, endChar: 3 },
    ])
  })
})

describe('alignTimings', () => {
  it('times a Japanese sentence from marks whose words match the gloss', () => {
    const text = '駅はどこですか？'
    const gloss = [entry('駅', 0), entry('は', 0), entry('どこ', 1), entry('ですか', 1)]
    const marks = marksFor(text, ['駅', 'は', 'どこ', 'ですか'], [100, 400, 600, 900])
    const t = alignTimings(text, gloss, marks, 1500)
    expect(t?.estimated).toBe(false)
    expect(t?.words).toEqual([
      { startMs: 100, endMs: 400 },
      { startMs: 400, endMs: 600 },
      { startMs: 600, endMs: 900 },
      { startMs: 900, endMs: 1500 },
    ])
    expect(t?.chunks).toEqual([
      { startMs: 100, endMs: 600 },
      { startMs: 600, endMs: 1500 },
    ])
  })

  it('times Spanish with punctuation and accents, the last word ending at the audio end', () => {
    const text = '¿Dónde está la estación?'
    const gloss = [entry('Dónde', 0), entry('está', 0), entry('la', 1), entry('estación', 1)]
    const marks = marksFor(text, ['Dónde', 'está', 'la', 'estación'], [50, 400, 700, 800])
    const t = alignTimings(text, gloss, marks, 1600)
    expect(t?.words.map((w) => w.startMs)).toEqual([50, 400, 700, 800])
    expect(t?.words[3]?.endMs).toBe(1600)
    expect(t?.chunks).toEqual([
      { startMs: 50, endMs: 700 },
      { startMs: 700, endMs: 1600 },
    ])
  })

  it('splits time inside a mark that merges two gloss words', () => {
    const text = 'ありがとうございます'
    const gloss = [entry('ありがとう', 0), entry('ございます', 0)]
    const marks = marksFor(text, [text], [0])
    const t = alignTimings(text, gloss, marks, 1000)
    expect(t?.estimated).toBe(false)
    expect(t?.words).toEqual([
      { startMs: 0, endMs: 500 },
      { startMs: 500, endMs: 1000 },
    ])
  })

  it('joins several marks when one gloss word spans them', () => {
    const text = 'ありがとう'
    const gloss = [entry('ありがとう', 0)]
    const marks = marksFor(text, ['あり', 'がとう'], [0, 400])
    const t = alignTimings(text, gloss, marks, 1000)
    expect(t?.words).toEqual([{ startMs: 0, endMs: 1000 }])
  })

  it('handles a mark offset after 4-byte and 2-byte characters', () => {
    const text = 'é𠮷 ok'
    const gloss = [entry('é𠮷', 0), entry('ok', 1)]
    const marks = marksFor(text, ['é𠮷', 'ok'], [0, 600])
    const t = alignTimings(text, gloss, marks, 900)
    expect(t?.words).toEqual([
      { startMs: 0, endMs: 600 },
      { startMs: 600, endMs: 900 },
    ])
  })

  it('falls back to estimated spans when there are no marks', () => {
    const gloss = [entry('ab', 0), entry('cdef', 1)]
    const t = alignTimings('abcdef', gloss, null, 600)
    expect(t).toEqual({
      words: [
        { startMs: 0, endMs: 200 },
        { startMs: 200, endMs: 600 },
      ],
      chunks: [
        { startMs: 0, endMs: 200 },
        { startMs: 200, endMs: 600 },
      ],
      estimated: true,
    })
  })

  it('falls back when a gloss word is not found in the text', () => {
    const marks = marksFor('hola', ['hola'], [0])
    expect(alignTimings('hola', [entry('adios', 0)], marks, 500)?.estimated).toBe(true)
  })

  it('returns null with no gloss to time', () => {
    expect(alignTimings('hola', [], null, 500)).toBeNull()
  })

  it('never lets spans run backwards', () => {
    const text = 'abcd'
    const marks: SpeechMark[] = [
      { time: 500, start: 0, end: 2, value: 'ab' },
      { time: 100, start: 2, end: 4, value: 'cd' },
    ]
    const t = alignTimings(text, [entry('ab', 0), entry('cd', 1)], marks, 1000)
    for (const w of t?.words ?? []) expect(w.endMs).toBeGreaterThanOrEqual(w.startMs)
  })
})

describe('estimateTimings and spanAt', () => {
  it('weights by character length and flags the estimate', () => {
    const t = estimateTimings([entry('a', 0), entry('bbb', 0)], 400)
    expect(t.estimated).toBe(true)
    expect(t.words[0]).toEqual({ startMs: 0, endMs: 100 })
    expect(t.chunks).toEqual([{ startMs: 0, endMs: 400 }])
  })
  it('finds the span playing at a time', () => {
    const spans = [
      { startMs: 0, endMs: 100 },
      { startMs: 100, endMs: 250 },
    ]
    expect(spanAt(spans, 0)).toBe(0)
    expect(spanAt(spans, 100)).toBe(1)
    expect(spanAt(spans, 250)).toBe(-1)
  })
})

describe('mp3DurationMs', () => {
  function frames(n: number, header: number[], size: number): Uint8Array {
    const out = new Uint8Array(n * size)
    for (let i = 0; i < n; i++) out.set(header, i * size)
    return out
  }
  it('sums MPEG-2 Layer III frames at 24 kHz', () => {
    expect(mp3DurationMs(frames(100, [0xff, 0xf3, 0x64, 0xc0], 144))).toBe(2400)
  })
  it('sums MPEG-1 Layer III frames at 44.1 kHz and skips an ID3v2 tag', () => {
    const tag = new Uint8Array(10 + 20)
    tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20])
    const body = frames(100, [0xff, 0xfb, 0x90, 0x00], 417)
    const all = new Uint8Array(tag.length + body.length)
    all.set(tag)
    all.set(body, tag.length)
    expect(mp3DurationMs(all)).toBe(Math.round((100 * 1152 * 1000) / 44100))
  })
  it('returns null for bytes that are not an MP3', () => {
    expect(mp3DurationMs(Uint8Array.from([1, 2, 3, 4, 5, 6]))).toBeNull()
  })
})
