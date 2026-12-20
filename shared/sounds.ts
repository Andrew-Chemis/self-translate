import type { LangCode } from './languages.ts'
import { lcsMarks, normalizeKana, scoreMatch, type MatchTarget } from './match.ts'
import { isRomajiInput } from './romaji.ts'
import { latinSyllables } from './syllables.ts'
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

/** Accents removed, so a heard "gustaria" lines up with the target "gustaría". */
const fold = (unit: string): string => unit.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Lowercase words with their accents, which the syllable rules need. */
const accentedWords = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** The sounds of one gloss entry: morae of its reading (Japanese), or syllables of the word (Spanish, Italian). */
export function soundsOfWord(lang: LangCode, entry: GlossEntry): string[] {
  return lang === 'ja'
    ? japaneseMorae(entry.reading || entry.word)
    : accentedWords(entry.word).flatMap((w) => latinSyllables(lang, w))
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
      : latinMarks(lang, target, units, transcript)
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

/** Spanish and Italian: each word that was not heard whole is aligned, syllable by syllable, with its best-sharing heard word. */
function latinMarks(
  lang: LangCode,
  target: MatchTarget,
  units: string[][],
  transcript: string,
): boolean[][] {
  const heardWords = accentedWords(transcript)
  const heard = heardWords.map((w) => latinSyllables(lang, w).map(fold))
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
