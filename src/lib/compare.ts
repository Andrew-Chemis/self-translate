import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { latinTokens, scoreMatch, type MatchTarget } from '../../shared/match.ts'
import type { GlossEntry } from '../../shared/types.ts'
import { chunkForms, type Script } from './script.ts'

/** One piece of a sentence held against another: a Japanese chunk, or a Spanish or Italian word. */
export interface CompareUnit {
  text: string
  /** Romaji of a Japanese piece shown in kanji or kana; otherwise empty. */
  reading: string
  meaning: string
  /** False when the other sentence does not have it; null for punctuation. */
  matched: boolean | null
}

const bare = (text: string): string => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

/** The pieces of `target`, each marked by whether `other` has it, using the word match. */
export function compareUnits(
  lang: LangCode,
  target: MatchTarget,
  other: string,
  script: Script,
): CompareUnit[] {
  const { words } = scoreMatch(lang, target, other)
  if (!LANGUAGES[lang].hasReadings) {
    const meanings = new Map(
      target.gloss.map((g) => [latinTokens(g.word).join(' '), g.meaning] as const),
    )
    return words.map((w) => {
      const tokens = latinTokens(w.text)
      const meaning =
        meanings.get(tokens.join(' ')) ?? tokens.flatMap((t) => meanings.get(t) ?? []).join(' ')
      return { text: w.text, reading: '', meaning, matched: w.matched }
    })
  }
  // The Japanese match gives one mark per gloss entry; a chunk is kept when all its words are.
  const chunks = new Map<number, Array<{ entry: GlossEntry; matched: boolean }>>()
  target.gloss.forEach((entry, i) => {
    const matched = words[i]?.matched
    if (matched === null || matched === undefined) return
    const list = chunks.get(entry.chunk) ?? []
    list.push({ entry, matched })
    chunks.set(entry.chunk, list)
  })
  return [...chunks.values()].map((list) => {
    const entries = list.map((l) => l.entry)
    const romaji = entries.map((e) => e.romaji || e.reading || e.word).join(' ')
    return {
      text: chunkForms(entries, script, true).headline,
      reading: script === 'romaji' ? '' : romaji,
      meaning: entries.map((e) => e.meaning).join(' '),
      matched: list.every((l) => l.matched),
    }
  })
}

/** "Missing: X (reading, meaning); Y (meaning)", or '' when nothing is missing. */
export function missingParts(units: readonly CompareUnit[]) {
  return units
    .filter((u) => u.matched === false)
    .map((u) => ({
      text: bare(u.text),
      note: [u.reading, u.meaning].filter(Boolean).join(', '),
    }))
}
