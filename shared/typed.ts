import type { LangCode } from './languages.ts'
import { scoreMatch, type MatchResult, type MatchTarget } from './match.ts'
import { foldRomaji, isRomajiInput, romajiToKana } from './romaji.ts'

/** Each space-separated word folded and converted alone, then joined. */
const foldTokens = (text: string): string =>
  text
    .split(/\s+/)
    .map((token) => romajiToKana(foldRomaji(token)))
    .join('')

/**
 * Like `scoreMatch`, for typed text: Japanese typed in Latin letters is compared with each word's
 * romaji, with the spellings that vary folded away.
 */
export function scoreTyped(lang: LangCode, target: MatchTarget, text: string): MatchResult {
  if (lang !== 'ja' || !isRomajiInput(text)) return scoreMatch(lang, target, text)
  const folded = target.gloss.map((entry) => {
    const form = foldTokens(entry.romaji)
    return Object.assign({}, entry, { word: form, reading: form })
  })
  const result = scoreMatch('ja', { natural: target.natural, gloss: folded }, foldTokens(text))
  return {
    percent: result.percent,
    words: result.words.map((w, i) => ({
      text: target.gloss[i]?.word ?? w.text,
      matched: w.matched,
    })),
  }
}
