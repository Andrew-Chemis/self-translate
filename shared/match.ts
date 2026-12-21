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

/** Share of the compared words that were heard, so the number agrees with the ticks shown. */
export function wordPercent(words: readonly MatchedWord[]): number {
  const compared = words.filter((w) => w.matched !== null)
  if (compared.length === 0) return 0
  return Math.round((100 * compared.filter((w) => w.matched).length) / compared.length)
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
export function stripPunctuation(text: string): string {
  return text.replace(/[^\p{L}\p{N}\p{M}]/gu, '')
}

/** Japanese side of the comparison: width-folded, katakana as hiragana, no punctuation. */
export function normalizeKana(text: string): string {
  return stripPunctuation(katakanaToHiragana(text.normalize('NFKC'))).toLowerCase()
}

/**
 * Spanish and Italian words with their accents: lowercase, punctuation removed, split on spaces and
 * at an apostrophe, so the elided dov'è is the two words dov and è. Target and heard text go through
 * this one function.
 */
export function latinTokens(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/** Accents removed. */
export const foldAccents = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '')

/** Spanish and Italian words: lowercase, accents and punctuation removed, split on spaces and at an apostrophe. */
export function latinWords(text: string): string[] {
  return latinTokens(text).map(foldAccents)
}

const FINAL_ACCENT = /[àèéìíòóùú]$/u
const ANY_ACCENT = /[àèéìíîòóùú]/u

/**
 * Whether a transcript carries accents, so a word-final one (è against e, perché, più) is told
 * apart. Typed Italian often has none, so it stays lenient. Spanish always folds.
 */
export function accentStrict(lang: LangCode, heardText: string): boolean {
  return lang === 'it' && ANY_ACCENT.test(heardText.normalize('NFC').toLowerCase())
}

/** The comparison form of a token: accents folded, except a final accent when `strict`. */
export function tokenKey(token: string, strict: boolean): string {
  const t = token.normalize('NFC')
  return strict && FINAL_ACCENT.test(t) ? foldAccents(t.slice(0, -1)) + t.slice(-1) : foldAccents(t)
}

/** Index pairs of one longest common subsequence of `a` and `b`, with `same` deciding a match. */
export function lcsPairs<A, B>(
  a: readonly A[],
  b: readonly B[],
  same: (x: A, y: B) => boolean,
): Array<[number, number]> {
  const table = Array.from({ length: a.length + 1 }, () =>
    Array.from<number>({ length: b.length + 1 }).fill(0),
  )
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] = same(a[i]!, b[j]!)
        ? table[i + 1]![j + 1]! + 1
        : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (same(a[i]!, b[j]!)) pairs.push([i++, j++])
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++
    else j++
  }
  return pairs
}

/** Which elements of `a` belong to one longest common subsequence of `a` and `b`. */
export function lcsMarks<T>(a: readonly T[], b: readonly T[]): boolean[] {
  const marks = a.map(() => false)
  for (const [i] of lcsPairs(a, b, (x, y) => x === y)) marks[i] = true
  return marks
}

const percentOf = (common: number, a: number, b: number): number =>
  a === 0 && b === 0 ? 0 : Math.round((100 * common) / Math.max(a, b))

const COMMON = 1_000_000

/** The ways a word may be heard: its reading, and its surface form when that differs. */
function spellings(entry: GlossEntry): string[][] {
  const reading = normalizeKana(entry.reading || entry.word)
  const surface = normalizeKana(entry.word)
  const forms = reading === surface ? [reading] : [reading, surface]
  return forms.filter(Boolean).map((form) => Array.from(form))
}

/** Scores for one spelling: h[p][t] is the best score for chars from p on against the transcript from t on, given `next` for the words after it. */
function spellingTable(chars: string[], heard: string[], next: Float64Array): Float64Array[] {
  const m = heard.length
  const h: Float64Array[] = []
  h[chars.length] = next
  for (let p = chars.length - 1; p >= 0; p--) {
    const row = new Float64Array(m + 1)
    const below = h[p + 1] as Float64Array
    row[m] = (below[m] as number) - 1
    for (let t = m - 1; t >= 0; t--) {
      let v = Math.max(row[t + 1] as number, (below[t] as number) - 1)
      if (chars[p] === heard[t]) v = Math.max(v, (below[t + 1] as number) + COMMON - 1)
      row[t] = v
    }
    h[p] = row
  }
  return h
}

/**
 * Japanese: speech engines return kanji, kana or a mix, so each target word may be matched by its
 * reading or by its surface form. One alignment over the whole sentence picks, per word, the form
 * the transcript supports; the percentage and the per-word marks come from that same pass. A
 * score packs two things: the characters matched (high part) and, to break ties, how few target
 * characters were passed over (a shorter path scores higher).
 */
function matchJapanese(gloss: readonly GlossEntry[], transcript: string): MatchResult {
  const heard = [...normalizeKana(transcript)]
  const m = heard.length
  const words = gloss.map(spellings)
  // rows[i][f][p][t]: best score for the rest of word i spelled f, from char p and transcript t on.
  const rows: Float64Array[][][] = []
  let next = new Float64Array(m + 1)
  for (let i = gloss.length - 1; i >= 0; i--) {
    const tables: Float64Array[][] = []
    const best = new Float64Array(m + 1).fill(Number.NEGATIVE_INFINITY)
    for (const chars of words[i] as string[][]) {
      const h = spellingTable(chars, heard, next)
      tables.push(h)
      const top = h[0] as Float64Array
      for (let t = 0; t <= m; t++)
        if ((top[t] as number) > (best[t] as number)) best[t] = top[t] as number
    }
    rows[i] = tables
    next = words[i]?.length ? best : next
  }

  const out: MatchedWord[] = []
  const hits: number[] = []
  let common = 0
  let length = 0
  let t = 0
  gloss.forEach((entry, i) => {
    const forms = words[i] as string[][]
    if (forms.length === 0) {
      out.push({ text: entry.word, matched: null })
      return
    }
    const tables = rows[i] as Float64Array[][]
    let pick = 0
    forms.forEach((_, f) => {
      const here = (tables[f]?.[0]?.[t] as number) ?? Number.NEGATIVE_INFINITY
      if (here > ((tables[pick]?.[0]?.[t] as number) ?? Number.NEGATIVE_INFINITY)) pick = f
    })
    const h = tables[pick] as Float64Array[]
    const chars = forms[pick] as string[]
    let p = 0
    let hit = 0
    while (p < chars.length) {
      const v = (h[p] as Float64Array)[t] as number
      if (t < m && v === ((h[p] as Float64Array)[t + 1] as number)) t++
      else if (v === ((h[p + 1] as Float64Array)[t] as number) - 1) p++
      else {
        hit++
        p++
        t++
      }
    }
    common += hit
    length += chars.length
    hits[i] = hit
    out.push({ text: entry.word, matched: hit === chars.length })
  })
  common -= unanchored(out, hits, words)
  return { percent: percentOf(common, length, m), words: out }
}

/**
 * A one-character word (a particle such as は) is found by the alignment in any word of the
 * transcript that holds the same character, as the は of こんにちは. It counts as heard only when
 * a neighbouring word was heard too. Returns the characters taken back from the common count.
 */
function unanchored(
  out: MatchedWord[],
  hits: readonly number[],
  spelled: readonly string[][][],
): number {
  const comparable = out.flatMap((w, i) => (w.matched === null ? [] : [i]))
  if (comparable.length < 2) return 0
  const heardBefore = out.map((w) => w.matched === true)
  let taken = 0
  comparable.forEach((i, k) => {
    const single = (spelled[i] ?? []).every((form) => form.length === 1)
    if (!single || !heardBefore[i]) return
    const near = [comparable[k - 1], comparable[k + 1]].some(
      (n) => n !== undefined && heardBefore[n],
    )
    if (near) return
    ;(out[i] as MatchedWord).matched = false
    taken += hits[i] ?? 0
  })
  return taken
}

/** Spanish and Italian: whole words, compared with case removed and, mostly, accents. */
function matchLatin(lang: LangCode, natural: string, transcript: string): MatchResult {
  const strict = accentStrict(lang, transcript)
  const shown = natural.split(/\s+/).filter(Boolean)
  const tokens = shown.flatMap((w, i) =>
    latinTokens(w).map((t) => ({ key: tokenKey(t, strict), i })),
  )
  const heard = latinTokens(transcript).map((t) => tokenKey(t, strict))
  const marks = lcsMarks(
    tokens.map((t) => t.key),
    heard,
  )
  const matchedAt = new Map<number, boolean>()
  tokens.forEach((t, k) => matchedAt.set(t.i, (matchedAt.get(t.i) ?? true) && marks[k] === true))
  return {
    percent: percentOf(marks.filter(Boolean).length, tokens.length, heard.length),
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
    : matchLatin(lang, target.natural, transcript)
}

const tokenCount = (texts: readonly string[]): number =>
  texts.reduce((n, t) => n + latinTokens(t).length, 0)

/**
 * The gloss entry a word of a match belongs to, or -1. Japanese words are the entries themselves;
 * Spanish and Italian entries can hold several words, so both are walked by their tokens.
 */
export function glossIndexOf(
  words: readonly MatchedWord[],
  at: number,
  gloss: readonly GlossEntry[],
): number {
  if (at < 0) return -1
  if (words.length === gloss.length) return at
  const entries = gloss.map((g) => g.word)
  if (tokenCount(words.map((w) => w.text)) !== tokenCount(entries)) return -1
  let left = tokenCount(words.slice(0, at).map((w) => w.text))
  return entries.findIndex((entry) => (left -= latinTokens(entry).length) < 0)
}

/** The target words the transcript did not cover, in order. */
export function notHeardWords(words: readonly MatchedWord[]): string[] {
  return words.filter((w) => w.matched === false).map((w) => w.text)
}

/**
 * The index of the first missed word when every missed word comes after every heard one, which is
 * what an attempt that stopped early looks like; -1 when nothing was heard, nothing was missed or
 * a miss sits before a heard word.
 */
export function trailingMissFrom(words: readonly MatchedWord[]): number {
  const firstMiss = words.findIndex((w) => w.matched === false)
  const lastHit = words.findLastIndex((w) => w.matched === true)
  return firstMiss >= 0 && lastHit >= 0 && lastHit < firstMiss ? firstMiss : -1
}
