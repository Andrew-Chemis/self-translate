import { describe, expect, it } from 'vitest'
import { DAY_MS } from '../shared/dates.ts'
import {
  AGAIN_DELAY_MS,
  describeDue,
  isDue,
  masteryState,
  nextReview,
  sortByDue,
  summarize,
  weekDots,
} from '../src/lib/review.ts'

const now = new Date('2026-12-17T12:00:00Z')
const at = (ms: number) => new Date(now.getTime() + ms).toISOString()

describe('nextReview', () => {
  it('Again sets one day and is due in ten minutes', () => {
    expect(nextReview('again', 16, now)).toEqual({
      interval_days: 1,
      next_review_at: at(AGAIN_DELAY_MS),
    })
  })
  it('Got it starts at 1, then doubles', () => {
    const steps: number[] = []
    let interval = 0
    for (let i = 0; i < 5; i++) {
      interval = nextReview('got-it', interval, now).interval_days
      steps.push(interval)
    }
    expect(steps).toEqual([1, 2, 4, 8, 16])
    expect(nextReview('got-it', 8, now).next_review_at).toBe(at(8 * 2 * DAY_MS))
  })
  it('caps the interval at 60 days', () => {
    expect(nextReview('got-it', 32, now).interval_days).toBe(60)
    expect(nextReview('got-it', 60, now).interval_days).toBe(60)
  })
})

describe('masteryState', () => {
  it('is New before any practice', () => {
    expect(masteryState({ last_practiced_at: null, interval_days: 0 })).toBe('new')
  })
  it('is Learning under a week, including practice with no grade yet', () => {
    expect(masteryState({ last_practiced_at: at(0), interval_days: 0 })).toBe('learning')
    expect(masteryState({ last_practiced_at: at(0), interval_days: 6 })).toBe('learning')
  })
  it('is Known from 7 days', () => {
    expect(masteryState({ last_practiced_at: at(0), interval_days: 7 })).toBe('known')
    expect(masteryState({ last_practiced_at: at(0), interval_days: 60 })).toBe('known')
  })
})

describe('due and ordering', () => {
  const row = (
    id: string,
    next: string | null,
    flag = false,
    created = '2026-12-01T00:00:00Z',
  ) => ({
    id,
    practice_again: flag,
    next_review_at: next,
    created_at: created,
  })
  it('counts flagged and past-date rows as due, not future or unscheduled ones', () => {
    expect(isDue(row('a', null, true), now)).toBe(true)
    expect(isDue(row('b', at(-1)), now)).toBe(true)
    expect(isDue(row('c', at(1000)), now)).toBe(false)
    expect(isDue(row('d', null), now)).toBe(false)
  })
  it('orders by due date with undated flagged rows first', () => {
    const sorted = sortByDue([
      row('late', at(-1000)),
      row('flag', null, true),
      row('early', at(-5000)),
    ])
    expect(sorted.map((r) => r.id)).toEqual(['flag', 'early', 'late'])
  })
})

describe('weekDots', () => {
  it('marks the local days in the last seven that have a practice', () => {
    const today = new Date(2026, 11, 17, 9, 0)
    const dots = weekDots(
      [
        new Date(2026, 11, 17, 8).toISOString(),
        new Date(2026, 11, 15, 20).toISOString(),
        new Date(2026, 11, 1).toISOString(),
      ],
      today,
    )
    expect(dots).toEqual([false, false, false, false, true, false, true])
  })
})

describe('session summary', () => {
  it('counts practiced, now Known and the earliest next date', () => {
    const results = [
      { interval_days: 8, next_review_at: at(8 * DAY_MS) },
      { interval_days: 1, next_review_at: at(AGAIN_DELAY_MS) },
      { interval_days: 2, next_review_at: at(2 * DAY_MS) },
    ]
    expect(summarize(results)).toEqual({
      practiced: 3,
      nowKnown: 1,
      nextDue: at(AGAIN_DELAY_MS),
    })
    expect(summarize([])).toEqual({ practiced: 0, nowKnown: 0, nextDue: null })
  })
  it('describes a due date in plain words', () => {
    expect(describeDue(at(AGAIN_DELAY_MS), now)).toBe('in 10 minutes')
    expect(describeDue(at(DAY_MS), now)).toBe('tomorrow')
    expect(describeDue(at(4 * DAY_MS), now)).toBe('in 4 days')
    expect(describeDue(at(-1), now)).toBe('now')
  })
})
