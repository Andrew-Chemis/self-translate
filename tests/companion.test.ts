import { describe, expect, it } from 'vitest'
import { localDay } from '../shared/dates.ts'
import { describePartId, sessionFeedback, streakOf } from '../src/lib/companion.ts'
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
const feedback = (attempts: AttemptRecord[], proofToDo = false) =>
  sessionFeedback({ attempts, name: describePartId, proofToDo })

describe('sessionFeedback', () => {
  it('counts each sentence once, by its latest whole try, typed or spoken', () => {
    const f = feedback([
      attempt('full', ['ja:w:水'], 'p1'),
      attempt('drill', [], 'p1'),
      attempt('full', [], 'p1'),
      attempt('full', [], 'p2'),
      attempt('full', ['ja:w:トイレ'], 'p3'),
    ])
    expect(f.practiced).toBe('3 sentences, 2 right.')
    expect(f.learn).toBe('the word トイレ.')
  })

  it('writes one sentence in the singular and leaves out what is not there', () => {
    const f = feedback([attempt('full', [])])
    expect(f).toEqual({
      practiced: '1 sentence, 1 right.',
      learn: '',
      next: 'say a new sentence on Speak.',
    })
  })

  it('names three words at most, then how many more', () => {
    const f = feedback([attempt('full', ['ja:w:a', 'ja:w:b', 'ja:w:c', 'ja:w:d', 'ja:w:e'])])
    expect(f.learn).toBe('the word a, the word b, the word c and 2 more.')
  })

  it('sends the learner to the proof when it is still to do', () => {
    expect(feedback([], true).practiced).toBe('')
    expect(feedback([], true).next).toBe("this week's proof is waiting.")
  })
})
