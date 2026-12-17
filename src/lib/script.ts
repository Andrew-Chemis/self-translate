import { locateWords } from '../../shared/align.ts'
import type { GlossEntry } from '../../shared/types.ts'

/** Japanese writing: kanji as written, kana readings, or romaji. */
export type Script = 'kanji' | 'kana' | 'romaji'

export const SCRIPT_KEY = 'self-translate.script'
export const SCRIPTS: ReadonlyArray<Script> = ['kanji', 'kana', 'romaji']

export function isScript(value: unknown): value is Script {
  return value === 'kanji' || value === 'kana' || value === 'romaji'
}

export function loadScript(storage: Pick<Storage, 'getItem'> | null): Script {
  try {
    const saved = storage?.getItem(SCRIPT_KEY)
    return isScript(saved) ? saved : 'kanji'
  } catch {
    return 'kanji'
  }
}

/** The BCP 47 tag for text in this script; romaji is Japanese in Latin letters. */
export function scriptLang(script: Script, bcp47: string): string {
  return script === 'romaji' ? 'ja-Latn' : bcp47
}

type Readable = Pick<GlossEntry, 'word' | 'reading' | 'romaji'>

/** One word in the chosen script, falling back to the next form that exists. */
export function displayWord(entry: Readable, script: Script): string {
  if (script === 'kana') return entry.reading || entry.word
  if (script === 'romaji') return entry.romaji || entry.reading || entry.word
  return entry.word
}

/** The other two forms of a word, muted beside the headline, without repeats or blanks. */
export function otherForms(entry: Readable, script: Script): string[] {
  const shown = displayWord(entry, script)
  const seen = new Set([shown])
  const forms: string[] = []
  for (const s of SCRIPTS) {
    if (s === script) continue
    const form = displayWord(entry, s)
    if (!seen.has(form)) {
      seen.add(form)
      forms.push(form)
    }
  }
  return forms
}

const PUNCTUATION = /^[\p{P}\p{S}\s]+$/u

/**
 * The sentence in the chosen script, built from the gloss. Kanji keeps `natural` verbatim.
 * Kana gets a space between chunks, romaji a space between words; punctuation stays attached.
 */
export function buildSentence(
  natural: string,
  gloss: ReadonlyArray<GlossEntry>,
  script: Script,
): string {
  if (script === 'kanji' || gloss.length === 0) return natural
  let out = ''
  gloss.forEach((entry, i) => {
    const text = displayWord(entry, script)
    const prev = gloss[i - 1]
    const boundary = script === 'romaji' || (prev !== undefined && prev.chunk !== entry.chunk)
    if (i > 0 && boundary && !PUNCTUATION.test(text)) out += ' '
    out += text
  })
  return out
}

export interface SentencePart {
  text: string
  /** Index of the gloss entry this text is, or null for text between words. */
  word: number | null
}

/**
 * `natural` cut into the gloss words and the text between them, so the sentence can be shown
 * verbatim with each word tappable. Null when a word cannot be found in the text.
 */
export function naturalParts(
  natural: string,
  gloss: ReadonlyArray<GlossEntry>,
): SentencePart[] | null {
  const ranges = locateWords(natural, gloss)
  if (!ranges) return null
  const parts: SentencePart[] = []
  let cursor = 0
  ranges.forEach((r, i) => {
    if (r === 'empty') return
    if (r.startChar > cursor) parts.push({ text: natural.slice(cursor, r.startChar), word: null })
    parts.push({ text: natural.slice(r.startChar, r.endChar), word: i })
    cursor = r.endChar
  })
  if (cursor < natural.length) parts.push({ text: natural.slice(cursor), word: null })
  return parts
}

/** The sentence as parts in the chosen script: verbatim `natural` for kanji, else the gloss. */
export function sentenceParts(
  natural: string,
  gloss: ReadonlyArray<GlossEntry>,
  script: Script,
): SentencePart[] {
  if (script === 'kanji') {
    const parts = naturalParts(natural, gloss)
    if (parts) return parts
    return [{ text: natural, word: null }]
  }
  const parts: SentencePart[] = []
  gloss.forEach((entry, i) => {
    const text = displayWord(entry, script)
    const prev = gloss[i - 1]
    const boundary = script === 'romaji' || (prev !== undefined && prev.chunk !== entry.chunk)
    if (i > 0 && boundary && !PUNCTUATION.test(text)) parts.push({ text: ' ', word: null })
    parts.push({ text, word: i })
  })
  return parts.length > 0 ? parts : [{ text: natural, word: null }]
}

function joinTexts(texts: string[], separator: string): string {
  return texts.reduce(
    (out, text, i) => out + (i > 0 && separator && !PUNCTUATION.test(text) ? separator : '') + text,
    '',
  )
}

/** The words of one chunk in the chosen script: spaced for romaji and for languages with no readings. */
export function joinWords(
  entries: ReadonlyArray<Readable>,
  script: Script,
  hasReadings: boolean,
): string {
  const useScript = hasReadings ? script : 'kanji'
  const separator = !hasReadings || script === 'romaji' ? ' ' : ''
  return joinTexts(
    entries.map((e) => displayWord(e, useScript)),
    separator,
  )
}

/** A chunk's headline in the chosen script and its other forms, muted. */
export function chunkForms(
  entries: ReadonlyArray<Readable>,
  script: Script,
  hasReadings: boolean,
): { headline: string; others: string[] } {
  const headline = joinWords(entries, script, hasReadings)
  if (!hasReadings) return { headline, others: [] }
  const others: string[] = []
  for (const s of SCRIPTS) {
    if (s === script) continue
    const form = joinWords(entries, s, hasReadings)
    if (form !== headline && !others.includes(form)) others.push(form)
  }
  return { headline, others }
}
