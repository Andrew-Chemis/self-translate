import type { LangCode } from '../../shared/languages.ts'
import { GRADE_LABEL, combineGrade, type SayItGrade } from '../../shared/grade.ts'
import type { MatchResult, MatchTarget } from '../../shared/match.ts'
import { scoreMatch } from '../../shared/match.ts'
import { scoreTyped } from '../../shared/typed.ts'
import type { CheckResult } from '../../shared/types.ts'

/** Spoken, typed by hand, or assembled from a word bank's pieces. */
export type AnswerSource = 'voice' | 'typed' | 'bank'

export interface SayItOutcome {
  heard: string
  match: MatchResult
  /** Null when the meaning check could not run; the grade then rests on the word match. */
  check: CheckResult | null
  grade: SayItGrade
}

/** Both signals for one attempt, combined into the grade the learner sees. */
export function gradeAttempt(
  lang: LangCode,
  target: MatchTarget,
  transcript: string,
  check: CheckResult | null,
  from: AnswerSource = 'voice',
): SayItOutcome {
  const heard = transcript.trim()
  const match = from !== 'voice' ? scoreTyped(lang, target, heard) : scoreMatch(lang, target, heard)
  return {
    heard,
    match,
    check,
    grade: capAssembled(combineGrade(check?.verdict ?? null, match.percent), from === 'bank'),
  }
}

/** Pieces handed over by a word bank never earn better than close. */
function capAssembled(grade: SayItGrade, assembled: boolean): SayItGrade {
  return assembled && grade === 'correct' ? 'close' : grade
}

/** The line under the recorder: the grade, or what the pieces showed. */
export function gradeText(
  grade: SayItGrade,
  from: AnswerSource,
  checked = true,
  percent = 100,
): string {
  if (from !== 'bank' && !checked) {
    if (grade === 'correct') return percent === 100 ? 'Words: all matched' : 'Words: most matched'
    return grade === 'close' ? 'Words: some matched' : 'Words: not yet'
  }
  return from === 'bank' ? 'Built from pieces' : GRADE_LABEL[grade]
}
