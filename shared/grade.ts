import { LANGUAGES, type LangCode } from './languages.ts'
import { chunkForms, type Script } from './script.ts'
import type { CheckVerdict, GlossEntry } from './types.ts'

export type SayItGrade = 'correct' | 'close' | 'try-again'

/** A word match at or above this carries the grade when there was no meaning check. */
export const LENIENT_MATCH_PERCENT = 85
/** With no better signal, a word match from here up counts as close. */
const CLOSE_MATCH_PERCENT = 50

export const GRADE_LABEL: Record<SayItGrade, string> = {
  correct: 'Meaning: matches',
  close: 'Meaning: close',
  'try-again': 'Meaning: not yet',
}

/**
 * Lenient on purpose: speech recognizers confuse homophones, especially in Japanese, so a full word
 * match or a right meaning carries the grade. Otherwise the check decides, and the result never says
 * more than the check did. This is not a pronunciation score.
 * `verdict` is null when the meaning check was unavailable.
 */
export function combineGrade(verdict: CheckVerdict | null, matchPercent: number): SayItGrade {
  if (verdict === 'correct' || matchPercent === 100) return 'correct'
  if (verdict === 'off') return 'try-again'
  if (verdict === 'close') return 'close'
  if (matchPercent >= LENIENT_MATCH_PERCENT) return 'correct'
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
  script: Script = 'kanji',
): string {
  const first = gloss[0]
  if (!first) return natural.split(/\s+/)[0] ?? ''
  const { headline, others } = chunkForms(
    gloss.filter((g) => g.chunk === first.chunk),
    script,
    LANGUAGES[lang].hasReadings,
  )
  return others.length > 0 ? `${headline} (${others.join(', ')})` : headline
}
