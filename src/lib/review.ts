import type { PhraseRow } from '../../shared/types.ts'

export type Grade = 'again' | 'got-it'
export type Mastery = 'new' | 'learning' | 'known'

export const AGAIN_DELAY_MS = 10 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_INTERVAL_DAYS = 60
/** A phrase is Known once its interval reaches a week. */
export const KNOWN_INTERVAL_DAYS = 7

export interface Review {
  interval_days: number
  next_review_at: string
}

/** Again: one day, due again in ten minutes. Got it: double the interval from 1, capped at 60. */
export function nextReview(grade: Grade, intervalDays: number, now: Date): Review {
  if (grade === 'again') {
    return {
      interval_days: 1,
      next_review_at: new Date(now.getTime() + AGAIN_DELAY_MS).toISOString(),
    }
  }
  const interval = intervalDays < 1 ? 1 : Math.min(MAX_INTERVAL_DAYS, intervalDays * 2)
  return {
    interval_days: interval,
    next_review_at: new Date(now.getTime() + interval * DAY_MS).toISOString(),
  }
}

type MasteryRow = Pick<PhraseRow, 'last_practiced_at' | 'interval_days'>

export function masteryState(row: MasteryRow): Mastery {
  if (row.last_practiced_at === null && row.interval_days <= 0) return 'new'
  return row.interval_days >= KNOWN_INTERVAL_DAYS ? 'known' : 'learning'
}

export const MASTERY_LABEL: Record<Mastery, string> = {
  new: 'New',
  learning: 'Learning',
  known: 'Known',
}

type DueRow = Pick<PhraseRow, 'practice_again' | 'next_review_at'>

/** Due when flagged, or when its review date has come. */
export function isDue(row: DueRow, now: Date): boolean {
  if (row.practice_again) return true
  return row.next_review_at !== null && Date.parse(row.next_review_at) <= now.getTime()
}

/** Earliest due date first; a flagged phrase with no date counts as due long ago. */
export function sortByDue<T extends DueRow & Pick<PhraseRow, 'created_at'>>(rows: T[]): T[] {
  const key = (r: T) => (r.next_review_at === null ? 0 : Date.parse(r.next_review_at))
  return rows.toSorted((a, b) => key(a) - key(b) || a.created_at.localeCompare(b.created_at))
}

const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Seven flags, oldest first, ending today: whether anything was practised that local day. */
export function weekDots(practicedAt: ReadonlyArray<string>, now: Date): boolean[] {
  const days = new Set(practicedAt.map((iso) => localDay(new Date(iso))))
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i))
    return days.has(localDay(d))
  })
}

export interface SessionSummary {
  practised: number
  nowKnown: number
  /** The earliest next review among the graded phrases, or null when none was graded. */
  nextDue: string | null
}

export function summarize(results: ReadonlyArray<Review>): SessionSummary {
  const dates = results.map((r) => r.next_review_at).toSorted()
  return {
    practised: results.length,
    nowKnown: results.filter((r) => r.interval_days >= KNOWN_INTERVAL_DAYS).length,
    nextDue: dates[0] ?? null,
  }
}

/** "in 10 minutes", "tomorrow", "in 4 days" for a review date. */
export function describeDue(iso: string, now: Date): string {
  const ms = Date.parse(iso) - now.getTime()
  if (ms <= 0) return 'now'
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.round(ms / 3_600_000)
  if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.round(ms / DAY_MS)
  return days === 1 ? 'tomorrow' : `in ${days} days`
}
