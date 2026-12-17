import type { LangCode } from '../../shared/languages.ts'
import { combineGrade, type SayItGrade } from '../../shared/grade.ts'
import { scoreMatch, type MatchResult, type MatchTarget } from '../../shared/match.ts'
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
): SayItOutcome {
  const heard = transcript.trim()
  const match = scoreMatch(lang, target, heard)
  return { heard, match, check, grade: combineGrade(check?.verdict ?? null, match.percent) }
}
