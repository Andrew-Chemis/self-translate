import type { LangCode } from './languages.ts'
import type { CheckVerdict, GlossEntry } from './types.ts'

export type SayItGrade = 'correct' | 'close' | 'try-again'

/** A word match at or above this carries the grade, unless the meaning check said it means something else. */
export const LENIENT_MATCH_PERCENT = 85
/** With no better signal, a word match from here up counts as close. */
const CLOSE_MATCH_PERCENT = 50

export const GRADE_LABEL: Record<SayItGrade, string> = {
  correct: 'Meaning: matches',
  close: 'Meaning: close',
  'try-again': 'Meaning: not yet',
}

/**
 * Lenient on purpose: speech recognizers confuse homophones, especially in Japanese and
 * Chinese, so either signal can carry the grade. This is not a pronunciation score.
 * `verdict` is null when the meaning check was unavailable.
 */
export function combineGrade(verdict: CheckVerdict | null, matchPercent: number): SayItGrade {
  if (verdict === 'correct' || matchPercent === 100) return 'correct'
  // One missing word, such as a negation, can leave most words matched and the meaning reversed.
  if (verdict === 'off') return matchPercent >= 60 ? 'close' : 'try-again'
  if (matchPercent >= LENIENT_MATCH_PERCENT) return 'correct'
  if (verdict === 'close') return 'close'
  return matchPercent >= CLOSE_MATCH_PERCENT ? 'close' : 'try-again'
}

/** Spaced review: correct counts as "Got it"; close or off counts as "Again". */
export function reviewGradeFor(grade: SayItGrade): 'got-it' | 'again' {
  return grade === 'correct' ? 'got-it' : 'again'
}

/** The first chunk of the target, shown as the optional hint. */
export function firstChunkHint(
  lang: LangCode,
  natural: string,
  gloss: readonly GlossEntry[],
): string {
  const first = gloss[0]
  if (!first) return natural.split(/\s+/)[0] ?? ''
  const words = gloss.filter((g) => g.chunk === first.chunk).map((g) => g.word)
  return words.join(lang === 'ja' ? '' : ' ')
}
