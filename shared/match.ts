import type { LangCode } from './languages.ts'
import type { GlossEntry } from './types.ts'

/** One word of the target sentence and whether the speech engine's transcript covered it. */
export interface MatchedWord {
  text: string
  /** Null for a word with nothing to compare, such as punctuation. */
  matched: boolean | null
}

export interface MatchResult {
  /** Whole number, 0 to 100. */
  percent: number
  words: MatchedWord[]
}

const KATAKANA_FIRST = 0x30a1
const KATAKANA_LAST = 0x30f6
const KATA_TO_HIRA = 0x60

/** Katakana to hiragana; long-vowel marks and everything else stay as they are. */
export function katakanaToHiragana(text: string): string {
  let out = ''
  for (const ch of text) {
    const code = ch.codePointAt(0) as number
    out +=
      code >= KATAKANA_FIRST && code <= KATAKANA_LAST
        ? String.fromCodePoint(code - KATA_TO_HIRA)
        : ch
  }
  return out
}

/** Letters, digits and marks only: spaces, punctuation and symbols are dropped. */
function stripPunctuation(text: string): string {
  return text.replace(/[^\p{L}\p{N}\p{M}]/gu, '')
}

/** Japanese side of the comparison: width-folded, katakana as hiragana, no punctuation. */
export function normalizeKana(text: string): string {
  return stripPunctuation(katakanaToHiragana(text.normalize('NFKC'))).toLowerCase()
}

/** Spanish words: lowercase, accents and punctuation removed, split on spaces. */
export function spanishWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/** Which elements of `a` belong to one longest common subsequence of `a` and `b`. */
export function lcsMarks<T>(a: readonly T[], b: readonly T[]): boolean[] {
  const rows = a.length + 1
  const cols = b.length + 1
  const table: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] =
        a[i] === b[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
    }
  }
  const marks = new Array<boolean>(a.length).fill(false)
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      marks[i] = true
      i++
      j++
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      i++
    } else {
      j++
    }
  }
  return marks
}

const percentOf = (common: number, a: number, b: number): number =>
  a === 0 && b === 0 ? 0 : Math.round((100 * common) / Math.max(a, b))

/**
 * Japanese: the target's kana comes from the gloss readings (the word itself when it has no
 * reading), the transcript is folded to hiragana, and both are compared character by
 * character. Kanji in the transcript match nothing, which lowers the score.
 */
function matchJapanese(gloss: readonly GlossEntry[], transcript: string): MatchResult {
  const heard = [...normalizeKana(transcript)]
  const owners: number[] = []
  const chars: string[] = []
  gloss.forEach((entry, index) => {
    for (const ch of normalizeKana(entry.reading || entry.word)) {
      chars.push(ch)
      owners.push(index)
    }
  })
  const marks = lcsMarks(chars, heard)
  const total = new Map<number, number>()
  const hit = new Map<number, number>()
  marks.forEach((m, k) => {
    const o = owners[k] as number
    total.set(o, (total.get(o) ?? 0) + 1)
    if (m) hit.set(o, (hit.get(o) ?? 0) + 1)
  })
  const common = marks.filter(Boolean).length
  return {
    percent: percentOf(common, chars.length, heard.length),
    words: gloss.map((entry, index) => ({
      text: entry.word,
      matched: total.has(index) ? hit.get(index) === total.get(index) : null,
    })),
  }
}

/** Spanish: whole words, compared with accents and case removed. */
function matchSpanish(natural: string, transcript: string): MatchResult {
  const shown = natural.split(/\s+/).filter(Boolean)
  const target = shown.map((w) => spanishWords(w).join(''))
  const heard = spanishWords(transcript)
  const comparable = target.map((w, i) => ({ w, i })).filter((x) => x.w !== '')
  const marks = lcsMarks(
    comparable.map((x) => x.w),
    heard,
  )
  const matchedAt = new Map(comparable.map((x, k) => [x.i, marks[k] as boolean]))
  const common = marks.filter(Boolean).length
  return {
    percent: percentOf(common, comparable.length, heard.length),
    words: shown.map((text, i) => ({ text, matched: matchedAt.get(i) ?? null })),
  }
}

export interface MatchTarget {
  natural: string
  gloss: readonly GlossEntry[]
}

/** How much of the target sentence the speech engine's transcript covered. */
export function scoreMatch(lang: LangCode, target: MatchTarget, transcript: string): MatchResult {
  return lang === 'ja'
    ? matchJapanese(target.gloss, transcript)
    : matchSpanish(target.natural, transcript)
}
