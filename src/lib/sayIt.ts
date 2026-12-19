import type { LangCode } from '../../shared/languages.ts'
import { combineGrade, type SayItGrade } from '../../shared/grade.ts'
import type { MatchResult, MatchTarget } from '../../shared/match.ts'
import { scoreMatch } from '../../shared/match.ts'
import { scoreTyped } from '../../shared/typed.ts'
import type { CheckResult } from '../../shared/types.ts'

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
  typed = false,
): SayItOutcome {
  const heard = transcript.trim()
  const match = typed ? scoreTyped(lang, target, heard) : scoreMatch(lang, target, heard)
  return { heard, match, check, grade: combineGrade(check?.verdict ?? null, match.percent) }
}
