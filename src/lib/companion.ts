import { describeDue } from './review.ts'
import type { AttemptRecord } from './learnTypes.ts'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar day as yyyy-mm-dd. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Consecutive days with a finished session, ending today, or yesterday while today's is still to
 * do. It counts days, not how much was practised in them.
 */
export function streakOf(finishedDays: readonly string[], today: Date): number {
  const done = new Set(finishedDays)
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate())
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
  /** The attempts of this session, oldest first. */
  attempts: readonly AttemptRecord[]
  name: (partId: string) => string
  /** The part that comes back soonest, with its due time. */
  nextDue: { partId: string; at: string } | null
  /** This week's proof has not been taken. */
  proofToDo: boolean
  now: Date
}

export interface Feedback {
  improved: string
  fails: string
  next: string
}

/** Parts missed earlier in a phrase's attempts and absent from its latest one. */
function fixedParts(attempts: readonly AttemptRecord[]): string[] {
  const byPhrase = new Map<string, AttemptRecord[]>()
  for (const a of attempts) {
    if (a.phrase_key === null || a.mode === 'proof') continue
    const list = byPhrase.get(a.phrase_key) ?? []
    list.push(a)
    byPhrase.set(a.phrase_key, list)
  }
  const fixed = new Set<string>()
  for (const list of byPhrase.values()) {
    const last = new Set(list.at(-1)?.missed_part_ids ?? [])
    for (const earlier of list.slice(0, -1)) {
      for (const id of earlier.missed_part_ids) if (!last.has(id)) fixed.add(id)
    }
  }
  return [...fixed]
}

/** Parts missed in the latest attempt of a phrase, with how often they were missed in all. */
function stillFailing(attempts: readonly AttemptRecord[]): Array<[string, number]> {
  const counts = new Map<string, number>()
  const latest = new Map<string, Set<string>>()
  for (const a of attempts) {
    if (a.mode === 'proof') continue
    for (const id of a.missed_part_ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    latest.set(a.phrase_key ?? `anon:${latest.size}`, new Set(a.missed_part_ids))
  }
  const failing = new Set<string>()
  for (const ids of latest.values()) for (const id of ids) failing.add(id)
  return Array.from(failing, (id): [string, number] => [id, counts.get(id) ?? 0]).toSorted(
    (a, b) => b[1] - a[1],
  )
}

/** What improved, what still fails and what is next: one sentence each. */
export function sessionFeedback(input: FeedbackInput): Feedback {
  const { attempts, name, nextDue, proofToDo, now } = input
  const fixed = fixedParts(attempts)
  const failing = stillFailing(attempts)

  const improved =
    fixed.length > 0
      ? `You fixed ${fixed.slice(0, 3).map(name).join(', ')}.`
      : 'Nothing is fixed yet; this session sets the baseline.'
  const worst = failing[0]
  const fails = worst
    ? `${capital(name(worst[0]))} still fails: missed ${worst[1]} ${worst[1] === 1 ? 'time' : 'times'} in this session.`
    : 'Nothing failed in the latest try of each phrase.'
  let next = 'Next: practise a new phrase on Try it.'
  if (proofToDo) next = "Next: take this week's proof."
  else if (nextDue)
    next = `Next: ${name(nextDue.partId)} comes back ${describeDue(nextDue.at, now)}.`
  return { improved, fails, next }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })
}
