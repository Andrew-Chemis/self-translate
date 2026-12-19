import { Rating, createEmptyCard, fsrs, type Card, type State } from 'ts-fsrs'

/** What one try tells the scheduler: a full pass is Good, a pass after a drill Hard, a miss Again. */
export type Outcome = 'good' | 'hard' | 'again'

/** One part's FSRS card, as stored. Dates are ISO strings. */
export interface PartState {
  part_id: string
  stability: number
  difficulty: number
  due_at: string
  reps: number
  lapses: number
  state: number
  learning_steps: number
  scheduled_days: number
  last_review_at: string | null
}

const RATING = { good: Rating.Good, hard: Rating.Hard, again: Rating.Again } as const
const scheduler = fsrs({ enable_fuzz: false })

function toCard(s: PartState): Card {
  return {
    due: new Date(s.due_at),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: 0,
    scheduled_days: s.scheduled_days,
    learning_steps: s.learning_steps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state as State,
    last_review: s.last_review_at ? new Date(s.last_review_at) : undefined,
  } as Card
}

function fromCard(partId: string, c: Card): PartState {
  return {
    part_id: partId,
    stability: c.stability,
    difficulty: c.difficulty,
    due_at: c.due.toISOString(),
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    learning_steps: c.learning_steps,
    scheduled_days: c.scheduled_days,
    last_review_at: c.last_review ? c.last_review.toISOString() : null,
  }
}

/** The card after one review; a part never seen before starts as a new card. */
export function reviewPart(
  partId: string,
  previous: PartState | null,
  outcome: Outcome,
  now: Date,
): PartState {
  const card = previous ? toCard(previous) : createEmptyCard(now)
  return fromCard(partId, scheduler.next(card, now, RATING[outcome]).card)
}

export function isPartDue(state: Pick<PartState, 'due_at'>, now: Date): boolean {
  return Date.parse(state.due_at) <= now.getTime()
}

/** Parts that keep failing sort first: most lapses, then the earliest due. */
export function byUrgency<T extends Pick<PartState, 'lapses' | 'due_at'>>(states: T[]): T[] {
  return states.toSorted((a, b) => b.lapses - a.lapses || a.due_at.localeCompare(b.due_at))
}
