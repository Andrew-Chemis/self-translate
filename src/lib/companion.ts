import { localDay, startOfDay } from '../../shared/dates.ts'
import type { AttemptRecord } from './learnTypes.ts'

/**
 * Consecutive days with a finished session, ending today, or yesterday while today's is still to
 * do. It counts days, not how much was practiced in them.
 */
export function streakOf(finishedDays: readonly string[], today: Date): number {
  const done = new Set(finishedDays)
  const cursor = startOfDay(today)
  if (!done.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (done.has(localDay(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

/** "the sound つ" or "the word 水", read from a part id such as ja:s:つ. */
export function describePartId(id: string): string {
  const [, letter, ...surface] = id.split(':')
  const kind = { s: 'sound', w: 'word', p: 'pattern' }[letter ?? ''] ?? 'part'
  return `the ${kind} ${surface.join(':')}`
}

export interface FeedbackInput {
  /** Today's attempts, oldest first. */
  attempts: readonly AttemptRecord[]
  name: (partId: string) => string
  /** This week's proof has not been taken. */
  proofToDo: boolean
}

export interface Feedback {
  /** Empty when no sentence was checked, as when each was only marked. */
  practiced: string
  /** Empty when nothing was missed. */
  learn: string
  next: string
}

/** The attempts of each saved phrase, oldest first; attempts with no phrase are left out. */
function groupByPhrase(attempts: readonly AttemptRecord[]): AttemptRecord[][] {
  const byPhrase = new Map<string, AttemptRecord[]>()
  for (const a of attempts) {
    if (a.phrase_key === null) continue
    const list = byPhrase.get(a.phrase_key) ?? []
    list.push(a)
    byPhrase.set(a.phrase_key, list)
  }
  return [...byPhrase.values()]
}

/** Parts missed in the latest attempt of a phrase, with how often they were missed in all. */
function stillFailing(attempts: readonly AttemptRecord[]): Array<[string, number]> {
  const counts = new Map<string, number>()
  for (const a of attempts) {
    for (const id of a.missed_part_ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const latest = [
    ...groupByPhrase(attempts).flatMap((list) => list.at(-1) ?? []),
    ...attempts.filter((a) => a.phrase_key === null),
  ]
  const failing = new Set(latest.flatMap((a) => a.missed_part_ids))
  return Array.from(failing, (id): [string, number] => [id, counts.get(id) ?? 0]).toSorted(
    (a, b) => b[1] - a[1],
  )
}

/** What was practiced today, what is still to learn and what is next. */
export function sessionFeedback(input: FeedbackInput): Feedback {
  const { name, proofToDo } = input
  const practice = input.attempts.filter((a) => a.mode !== 'proof')
  const last = groupByPhrase(practice.filter((a) => a.mode === 'full')).flatMap(
    (list) => list.at(-1) ?? [],
  )
  const right = last.filter((a) => a.missed_part_ids.length === 0).length
  const missing = stillFailing(practice).map(([id]) => name(id))
  const more = missing.length > 3 ? ` and ${missing.length - 3} more` : ''
  return {
    practiced:
      last.length > 0
        ? `${last.length} ${last.length === 1 ? 'sentence' : 'sentences'}, ${right} right.`
        : '',
    learn: missing.length > 0 ? `${missing.slice(0, 3).join(', ')}${more}.` : '',
    next: proofToDo ? "this week's proof is waiting." : 'say a new sentence on Speak.',
  }
}
