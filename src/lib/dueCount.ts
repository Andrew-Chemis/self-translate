import type { LangCode } from '../../shared/languages.ts'
import { learnStore } from './learn.ts'
import { loadProgress } from './phrases.ts'

export interface DueCount {
  /** Sounds and words whose review time has come. */
  parts: number
  /** Saved sentences flagged or past their review date; none for a visitor. */
  phrases: number
  total: number
}

/** The one due count: the parts from the learning store plus the saved sentences from the account. */
export async function loadDue(lang: LangCode, anonymous: boolean, now: Date): Promise<DueCount> {
  const [due, progress] = await Promise.all([
    learnStore(anonymous).due(lang, now, 200),
    anonymous ? null : loadProgress(lang, now),
  ])
  const phrases = progress?.due ?? 0
  return { parts: due.length, phrases, total: due.length + phrases }
}
