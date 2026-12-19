import type { LangCode } from './languages.ts'
import { lcsMarks, normalizeKana, scoreMatch, type MatchTarget } from './match.ts'
import { isRomajiInput } from './romaji.ts'
import type { GlossEntry } from './types.ts'

const HAS_JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u

/** A sound the speech check did not hear, and the gloss entry (word) that holds it. */
export interface MissedSound {
  unit: string
  /** Index into the gloss. */
  wordIndex: number
  /** Position of the unit within its word. */
  position: number
}

const SMALL_KANA = new Set('ゃゅょぁぃぅぇぉゎ')

/** Hiragana (or any text) split into morae: a small kana joins the kana before it; っ, ん and ー each count. */
export function japaneseMorae(text: string): string[] {
  const out: string[] = []
  for (const ch of normalizeKana(text)) {
    if (SMALL_KANA.has(ch) && out.length > 0) out[out.length - 1] += ch
    else out.push(ch)
  }
  return out
}

const STRONG = new Set('aeoáéó')
const WEAK = new Set('iuüíú')
const ACCENTED_WEAK = new Set('íú')
const ONSET_CLUSTERS = new Set([
  'pl',
  'bl',
  'fl',
  'gl',
  'cl',
  'pr',
  'br',
  'fr',
  'gr',
  'cr',
  'tr',
  'dr',
])

interface Letter {
  text: string
  vowel: boolean
}

/** Letters of a word with ch, ll, rr, qu and silent-u gu (before e, i) as single consonants, and a final y as a vowel. */
function spanishLetters(word: string): Letter[] {
  const letters: Letter[] = []
  const chars = [...word]
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] as string
    const next = chars[i + 1] ?? ''
    const pair = c + next
    if (pair === 'ch' || pair === 'll' || pair === 'rr') {
      letters.push({ text: pair, vowel: false })
      i++
    } else if ((c === 'q' || c === 'g') && next === 'u' && /[eéií]/.test(chars[i + 2] ?? '')) {
      letters.push({ text: pair, vowel: false })
      i++
    } else if (c === 'y') {
      letters.push({ text: c, vowel: i === chars.length - 1 })
    } else {
      letters.push({ text: c, vowel: STRONG.has(c) || WEAK.has(c) })
    }
  }
  return letters
}

/** Two adjacent vowels form one syllable unless both are strong or the weak one carries the accent. */
function isHiatus(a: string, b: string): boolean {
  if (STRONG.has(a) && STRONG.has(b)) return true
  return ACCENTED_WEAK.has(a) || ACCENTED_WEAK.has(b)
}

function consonantSplit(run: string[]): number {
  if (run.length === 0) return 0
  if (run.length === 1) return 0
  const lastTwo = run.slice(-2).join('')
  return ONSET_CLUSTERS.has(lastTwo) ? run.length - 2 : run.length - 1
}

/** Rule-based Spanish syllables of one word, lowercase, keeping accents (gustaría: gus, ta, rí, a). */
export function spanishSyllables(word: string): string[] {
  const letters = spanishLetters(word.toLowerCase().replace(/[^\p{L}]/gu, ''))
  const nuclei: Array<{ from: number; to: number }> = []
  letters.forEach((l, i) => {
    if (!l.vowel) return
    const last = nuclei.at(-1)
    const prev = letters[i - 1]
    if (last && last.to === i - 1 && prev && !isHiatus(prev.text, l.text)) last.to = i
    else nuclei.push({ from: i, to: i })
  })
  if (nuclei.length < 2) return letters.length > 0 ? [letters.map((l) => l.text).join('')] : []

  // Each boundary is the index of the first letter of the next syllable.
  const starts = [0]
  for (let n = 1; n < nuclei.length; n++) {
    const gapFrom = (nuclei[n - 1] as { to: number }).to + 1
    const gapTo = (nuclei[n] as { from: number }).from
    const run = letters.slice(gapFrom, gapTo).map((l) => l.text)
    starts.push(gapFrom + consonantSplit(run))
  }
  return starts.map((s, k) =>
    letters
      .slice(s, starts[k + 1] ?? letters.length)
      .map((l) => l.text)
      .join(''),
  )
}

/** Accents removed, so a heard "gustaria" lines up with the target "gustaría". */
const fold = (unit: string): string => unit.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Lowercase words with their accents, which the syllable rules need. */
const accentedWords = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** The sounds of one gloss entry: morae of its reading (Japanese), or syllables of the word (Spanish). */
export function soundsOfWord(lang: LangCode, entry: GlossEntry): string[] {
  return lang === 'ja'
    ? japaneseMorae(entry.reading || entry.word)
    : accentedWords(entry.word).flatMap(spanishSyllables)
}

/**
 * The sounds of the target the transcript did not cover, each with the word that holds it. A word
 * the word-level match already found is whole; in the others the sounds are aligned one by one.
 * The speech engine returns words, so a sound here means "not in what it wrote down", which a
 * misspelled but correctly said word can also cause.
 */
export function missedSounds(
  lang: LangCode,
  target: MatchTarget,
  transcript: string,
  { typed = false }: { typed?: boolean } = {},
): MissedSound[] {
  // Romaji says nothing about morae, so a typed answer in it is judged by word only.
  if (lang === 'ja' && typed && isRomajiInput(transcript)) return []
  const units = target.gloss.map((entry) => soundsOfWord(lang, entry))
  const marks =
    lang === 'ja'
      ? japaneseMarks(target, units, transcript)
      : spanishMarks(target, units, transcript)
  // A spoken Japanese transcript with no kana or kanji ("OK") covers none of the target.
  const noJapanese = lang === 'ja' && !typed && !HAS_JAPANESE.test(transcript)
  return units.flatMap((list, wordIndex) =>
    list.flatMap((unit, position) =>
      !noJapanese && marks[wordIndex]?.[position] ? [] : [{ unit, wordIndex, position }],
    ),
  )
}

/** Per word, per sound: whether it was heard. Japanese has no word breaks in speech, so one alignment over the sentence. */
function japaneseMarks(target: MatchTarget, units: string[][], transcript: string): boolean[][] {
  const words = scoreMatch('ja', target, transcript).words
  const flat = units.flat().map(fold)
  const flatMarks = lcsMarks(flat, japaneseMorae(transcript).map(fold))
  let at = 0
  return units.map((list, wordIndex) => {
    const whole = words[wordIndex]?.matched === true
    return list.map(() => flatMarks[at++] === true || whole)
  })
}

/** Spanish: each word that was not heard whole is aligned, syllable by syllable, with its best-sharing heard word. */
function spanishMarks(target: MatchTarget, units: string[][], transcript: string): boolean[][] {
  const heardWords = accentedWords(transcript)
  const heard = heardWords.map((w) => spanishSyllables(w).map(fold))
  const whole = new Set(heardWords.map(fold))
  const heardCount = (word: string) => whole.has(fold(word))
  return units.map((list, wordIndex) => {
    const word = accentedWords(target.gloss[wordIndex]?.word ?? '').join('')
    if (heardCount(word)) return list.map(() => true)
    let best: boolean[] = list.map(() => false)
    for (const candidate of heard) {
      const marks = lcsMarks(list.map(fold), candidate)
      if (marks.filter(Boolean).length > best.filter(Boolean).length) best = marks
    }
    return best
  })
}

/** Whether `unit` of one word was heard when the learner said that word alone. */
export function soundHeard(
  lang: LangCode,
  entry: GlossEntry,
  unit: string,
  transcript: string,
): boolean {
  const misses = missedSounds(lang, { natural: entry.word, gloss: [entry] }, transcript)
  return !misses.some((m) => m.unit === unit)
}

/** The sound to drill first: the first one not heard, in reading order. */
export function firstMiss(misses: readonly MissedSound[]): MissedSound | null {
  return misses[0] ?? null
}
