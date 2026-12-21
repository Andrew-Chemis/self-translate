import type { PartState } from './fsrs.ts'
import { localDay, startOfDay } from '../../shared/dates.ts'
import { describeDue } from './review.ts'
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
  /** The attempts of this session, oldest first. */
  attempts: readonly AttemptRecord[]
  name: (partId: string) => string
  /** The part that comes back soonest, with its due time. */
  nextDue: { partId: string; at: string } | null
  /** This week's proof has not been taken. */
  proofToDo: boolean
  /** The sounds tracked so far, for the first session's baseline. */
  soundCount?: number
  /** No earlier day has a finished session. */
  firstSession?: boolean
  now: Date
}

export interface Feedback {
  /** What the first line reports: what improved, or on a first day what was practiced. */
  improvedLabel: 'Improved' | 'Practiced today'
  improved: string
  fails: string
  next: string
  /** The next step is the weekly proof, so the screen offers it as a button. */
  proofNext: boolean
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

/** Parts missed earlier in a phrase's attempts and absent from its latest one. */
function fixedParts(attempts: readonly AttemptRecord[]): string[] {
  const fixed = new Set<string>()
  for (const list of groupByPhrase(attempts)) {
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

/** What improved, what is not heard yet and what is next: one sentence each. */
export function sessionFeedback(input: FeedbackInput): Feedback {
  const { name, nextDue, proofToDo, now } = input
  const practice = input.attempts.filter((a) => a.mode !== 'proof')
  const fixed = fixedParts(practice)
  const failing = stillFailing(practice)

  const first = fixed.length === 0 && input.firstSession === true
  const improved =
    fixed.length > 0
      ? `The check now hears ${fixed.slice(0, 3).map(name).join(', ')}.`
      : baseline(input)
  const worst = failing[0]
  const fails = worst
    ? `${capital(name(worst[0]))} was not heard ${worst[1]} ${worst[1] === 1 ? 'time' : 'times'} in this session.`
    : 'nothing.'
  let next = 'say a new sentence on Speak.'
  if (proofToDo) next = "this week's proof is waiting."
  else if (nextDue)
    next = `${capital(name(nextDue.partId))} comes back ${describeDue(nextDue.at, now)}.`
  return {
    improvedLabel: first ? 'Practiced today' : 'Improved',
    improved,
    fails,
    next,
    proofNext: proofToDo,
  }
}

/** With nothing fixed, a first session says what it practiced; a later one says the review goes on. */
function baseline({ firstSession = false, soundCount = 0 }: FeedbackInput): string {
  if (!firstSession) return 'no sound moved up today, so the same ones stay in review.'
  if (soundCount === 0) return 'your own sentences.'
  return `${soundCount} ${soundCount === 1 ? 'sound' : 'sounds'}`
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export interface PartsTally {
  total: number
  steady: number
  learning: number
  notHeard: number
}

const REVIEW_STATE = 2
const RELEARNING_STATE = 3

/** Stability, in days, from which a part that has lapsed counts as steady again. */
const STEADY_DAYS = 7

/**
 * The sounds in the deck by FSRS state: steady once in review with no lapse (or a lapse long
 * recovered), not heard yet after a lapse that has not recovered, else learning.
 */
export function soundsTally(
  records: ReadonlyArray<{ part: { kind: string }; state: PartState }>,
): PartsTally {
  const tally: PartsTally = { total: 0, steady: 0, learning: 0, notHeard: 0 }
  for (const { part, state } of records) {
    if (part.kind !== 'sound') continue
    tally.total += 1
    const steady =
      state.state === REVIEW_STATE && (state.lapses === 0 || state.stability >= STEADY_DAYS)
    if (steady) tally.steady += 1
    else if (state.state === RELEARNING_STATE || state.lapses > 0) tally.notHeard += 1
    else tally.learning += 1
  }
  return tally
}
