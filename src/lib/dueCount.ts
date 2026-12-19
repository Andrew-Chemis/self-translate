import type { LangCode } from '../../shared/languages.ts'
import { learnStore } from './learn.ts'
import { loadProgress } from './phrases.ts'

export interface DueCount {
  /** Sounds and words whose review time has come and that a saved phrase can show. */
  parts: number
  /** Saved sentences flagged or past their review date; none for a visitor. */
  phrases: number
  total: number
}

/** The one due count: the parts from the learning store plus the saved sentences from the account. */
export async function loadDue(lang: LangCode, anonymous: boolean, now: Date): Promise<DueCount> {
  const store = learnStore(anonymous)
  const [parts, progress] = await Promise.all([
    store.dueCount(lang, now),
    anonymous ? null : loadProgress(lang, now),
  ])
  const phrases = progress?.due ?? 0
  return { parts, phrases, total: parts + phrases }
}
