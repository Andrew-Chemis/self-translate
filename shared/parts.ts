import type { LangCode } from './languages.ts'
import type { MatchTarget } from './match.ts'
import { missedSounds, soundsOfWord } from './sounds.ts'
import { scoreTyped } from './typed.ts'
import type { GlossEntry } from './types.ts'

export type PartKind = 'sound' | 'word' | 'pattern'

const KIND_LETTER: Record<PartKind, string> = { sound: 's', word: 'w', pattern: 'p' }
const KIND_OF: Record<string, PartKind> = { s: 'sound', w: 'word', p: 'pattern' }

/** A smallest piece of a phrase the learner is tracked on. */
export interface Part {
  /** `<lang>:<s|w|p>:<surface>`, such as ja:w:水, ja:s:つ or it:s:glia. */
  id: string
  lang: LangCode
  kind: PartKind
  surface: string
  reading: string
  meaning: string
}

export function partId(lang: LangCode, kind: PartKind, surface: string): string {
  return `${lang}:${KIND_LETTER[kind]}:${surface}`
}

/** The part an id names. The id holds the language, kind and surface; a phrase supplies the rest. */
export function partFromId(id: string): Part {
  const [lang, letter, ...surface] = id.split(':')
  const kind = KIND_OF[letter ?? ''] ?? 'sound'
  return { id, lang: lang as LangCode, kind, surface: surface.join(':'), reading: '', meaning: '' }
}

/** One sound as a part. */
export function soundPart(lang: LangCode, unit: string): Part {
  return {
    id: partId(lang, 'sound', unit),
    lang,
    kind: 'sound',
    surface: unit,
    reading: unit,
    meaning: '',
  }
}

/** A part and where it sits in one phrase. */
export interface PhrasePart extends Part {
  position: number
  /** The gloss entry that holds it. */
  wordIndex: number
}

/** The shown form of a word: Japanese as written, Spanish and Italian lowercase without punctuation, keeping an apostrophe (dov'è). */
function wordSurface(lang: LangCode, entry: GlossEntry): string {
  return lang === 'ja'
    ? entry.word.trim()
    : entry.word
        .toLowerCase()
        .replace(/\u2019/g, "'")
        .replace(/[^\p{L}\p{N}']/gu, '')
        .trim()
}

/**
 * The parts of a phrase in reading order: each word, then the sounds inside it. Punctuation has no
 * sounds and is skipped. A word or sound that repeats keeps one id and one entry per position.
 */
export function partsOfPhrase(
  lang: LangCode,
  translation: { gloss: readonly GlossEntry[] },
): PhrasePart[] {
  const out: PhrasePart[] = []
  translation.gloss.forEach((entry, wordIndex) => {
    const sounds = soundsOfWord(lang, entry)
    const surface = wordSurface(lang, entry)
    if (sounds.length === 0 || surface === '') return
    out.push({
      id: partId(lang, 'word', surface),
      lang,
      kind: 'word',
      surface,
      reading: entry.reading,
      meaning: entry.meaning,
      position: out.length,
      wordIndex,
    })
    for (const unit of sounds) {
      out.push({ ...soundPart(lang, unit), position: out.length, wordIndex })
    }
  })
  return out
}

/** The distinct parts, first occurrence wins. */
function uniqueParts<T extends Part>(parts: readonly T[]): T[] {
  const seen = new Set<string>()
  return parts.filter((p) => !seen.has(p.id) && seen.add(p.id))
}

export interface AttemptParts {
  /** Every distinct part of the phrase. */
  parts: Part[]
  heardIds: string[]
  missedIds: string[]
}

/**
 * Which parts one transcript covered. A sound is missed when any copy of it was missed; a word is
 * missed when any of its sounds was. The speech engine returns words, so this is "not in what it
 * wrote down", never a pronunciation grade. Typed text says nothing about sounds, so `typed`
 * judges the words only.
 */
export function attemptParts(
  lang: LangCode,
  target: MatchTarget,
  transcript: string,
  { typed = false }: { typed?: boolean } = {},
): AttemptParts {
  const all = partsOfPhrase(lang, target)
  const wordParts = all.filter((p) => p.kind === 'word')
  if (typed) {
    const marks = scoreTyped(lang, target, transcript).words
    const missedWords =
      lang === 'ja'
        ? new Set(marks.flatMap((w, i) => (w.matched === false ? [i] : [])))
        : new Set(missedSounds(lang, target, transcript).map((m) => m.wordIndex))
    const missedIds = new Set(
      wordParts.filter((p) => missedWords.has(p.wordIndex)).map((p) => p.id),
    )
    const parts = uniqueParts(wordParts)
    return {
      parts,
      missedIds: [...missedIds],
      heardIds: parts.map((p) => p.id).filter((id) => !missedIds.has(id)),
    }
  }
  const misses = missedSounds(lang, target, transcript)
  const missedWords = new Set(misses.map((m) => m.wordIndex))
  const missedSoundIds = new Set(misses.map((m) => partId(lang, 'sound', m.unit)))
  const missed = (p: PhrasePart) =>
    p.kind === 'word' ? missedWords.has(p.wordIndex) : missedSoundIds.has(p.id)
  const parts = uniqueParts(all)
  const missedIds = new Set(all.filter(missed).map((p) => p.id))
  return {
    parts,
    missedIds: [...missedIds],
    heardIds: parts.map((p) => p.id).filter((id) => !missedIds.has(id)),
  }
}
