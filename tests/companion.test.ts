import { describe, expect, it } from 'vitest'
import { localDay } from '../shared/dates.ts'
import { sessionFeedback, soundsTally, streakOf } from '../src/lib/companion.ts'
import type { AttemptRecord } from '../src/lib/learnTypes.ts'

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12)

describe('streakOf', () => {
  const days = ['2026-12-16', '2026-12-17', '2026-12-18']
  it('counts consecutive finished days up to today', () => {
    expect(streakOf([...days, '2026-12-19'], at(2026, 12, 19))).toBe(4)
  })
  it('keeps the streak alive until today is over', () => {
    expect(streakOf(days, at(2026, 12, 19))).toBe(3)
  })
  it('resets after a missed day and counts days, not volume', () => {
    expect(streakOf(days, at(2026, 12, 21))).toBe(0)
    expect(streakOf(['2026-12-10', '2026-12-10', '2026-12-18'], at(2026, 12, 18))).toBe(1)
  })
  it('formats a local day', () => {
    expect(localDay(at(2026, 1, 5))).toBe('2026-01-05')
  })
})

const attempt = (mode: AttemptRecord['mode'], missed: string[], key = 'p1'): AttemptRecord => ({
  phrase_key: key,
  lang: 'ja',
  mode,
  match_percent: null,
  missed_part_ids: missed,
  created_at: '2026-12-19T10:00:00.000Z',
})
const names: Record<string, string> = {
  'ja:s:つ': 'the sound つ',
  'ja:s:ず': 'the sound ず',
}
const name = (id: string) => names[id] ?? id
const now = new Date('2026-12-19T10:05:00.000Z')

describe('sessionFeedback', () => {
  it('says what was fixed after a miss and a passing drill', () => {
    const f = sessionFeedback({
      attempts: [attempt('full', ['ja:s:つ']), attempt('drill', [])],
      name,
      nextDue: { partId: 'ja:s:つ', at: '2026-12-19T10:15:00.000Z' },
      proofToDo: false,
      now,
    })
    expect(f.improved).toBe('The check now hears the sound つ.')
    expect(f.fails).toBe('nothing.')
    expect(f.next).toBe('The sound つ comes back in 10 minutes.')
  })

  it('names the sound that was not heard and sends the learner to the proof when it is due', () => {
    const f = sessionFeedback({
      attempts: [attempt('full', ['ja:s:ず']), attempt('full', ['ja:s:ず', 'ja:s:つ'])],
      name,
      nextDue: null,
      proofToDo: true,
      now,
    })
    expect(f.improved).toBe('no sound moved up today, so the same ones stay in review.')
    expect(f.fails).toBe('The sound ず was not heard 2 times in this session.')
    expect(f.next).toBe("this week's proof is waiting.")
    expect(f.proofNext).toBe(true)
  })

  it('sets a baseline in a first session', () => {
    const f = sessionFeedback({
      attempts: [attempt('full', ['ja:s:ず'])],
      name,
      nextDue: null,
      proofToDo: false,
      firstSession: true,
      soundCount: 6,
      now,
    })
    expect([f.improvedLabel, f.improved]).toEqual(['Practiced today', '6 sounds'])
  })

  it('falls back to a new phrase when nothing is scheduled', () => {
    const f = sessionFeedback({ attempts: [], name, nextDue: null, proofToDo: false, now })
    expect(f.next).toBe('say a new sentence on Speak.')
  })
})

describe('soundsTally', () => {
  const rec = (kind: string, state: number, lapses: number) => ({
    part: { kind },
    state: { state, lapses, stability: 1 } as never,
  })
  it('counts sounds only, by FSRS state and lapses', () => {
    const t = soundsTally([
      rec('sound', 2, 0),
      rec('sound', 2, 1),
      rec('sound', 1, 0),
      rec('sound', 3, 1),
      rec('sound', 1, 2),
      rec('word', 2, 0),
    ])
    expect(t).toEqual({ total: 5, steady: 1, learning: 1, notHeard: 3 })
  })
})
