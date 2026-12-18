import type { PhraseResult } from '../../shared/types.ts'

/** Translations of one English sentence, one per target language. */
export interface Translated {
  text: string
  results: Partial<Record<string, PhraseResult>>
}

/** The result for this language; a result for any other language is never returned. */
export function resultFor(t: Translated | null, lang: string): PhraseResult | null {
  const result = t?.results[lang]
  return result && result.target_lang === lang ? result : null
}

/** Adds a result; a different sentence starts a fresh set. */
export function withResult(t: Translated | null, text: string, result: PhraseResult): Translated {
  const results = t && t.text === text ? t.results : {}
  return { text, results: { ...results, [result.target_lang]: result } }
}

/** Swaps a result for the same language, such as after an audio retry. */
export function replaceResult(t: Translated | null, result: PhraseResult): Translated | null {
  return t && t.results[result.target_lang]
    ? { ...t, results: { ...t.results, [result.target_lang]: result } }
    : t
}

/** The sentence to translate on a language switch: only an unedited one with no result yet. */
export function sentenceToTranslate(
  text: string,
  lang: string,
  t: Translated | null,
): string | null {
  if (!t || text.trim() !== t.text || resultFor(t, lang)) return null
  return t.text
}
