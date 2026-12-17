import { beforeEach, describe, expect, it, vi } from 'vitest'
import { arrowTarget } from '../src/lib/keys.ts'
import { friendlyMessage } from '../src/lib/errors.ts'
import { dueFilter, filterPhrases, gradePhrase } from '../src/lib/phrases.ts'
import type { PhraseRow } from '../shared/types.ts'

const mocks = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn() }))
vi.mock('../src/lib/backend.ts', () => ({
  backend: () => ({
    from: () => ({
      update: (patch: unknown) => {
        mocks.update(patch)
        return { eq: mocks.eq }
      },
    }),
  }),
}))

describe('gradePhrase', () => {
  beforeEach(() => {
    mocks.update.mockClear()
    mocks.eq.mockReset().mockResolvedValue({ error: null })
  })
  const now = new Date('2026-12-17T12:00:00Z')

  it('Got it doubles the interval, schedules it and unflags the phrase', async () => {
    const patch = await gradePhrase(
      { id: 'a', interval_days: 4, practice_again: true },
      'got-it',
      now,
    )
    expect(patch).toMatchObject({ interval_days: 8, practice_again: false })
    expect(patch.next_review_at).toBe('2026-12-25T12:00:00.000Z')
    expect(mocks.update).toHaveBeenCalledWith(patch)
    expect(mocks.eq).toHaveBeenCalledWith('id', 'a')
  })

  it('Again keeps the flag and is due in ten minutes', async () => {
    const patch = await gradePhrase(
      { id: 'a', interval_days: 8, practice_again: true },
      'again',
      now,
    )
    expect(patch).toMatchObject({ interval_days: 1, practice_again: true })
    expect(patch.next_review_at).toBe('2026-12-17T12:10:00.000Z')
  })

  it('maps a database failure to plain text', async () => {
    mocks.eq.mockResolvedValue({ error: { message: 'new row violates row-level security policy' } })
    await expect(
      gradePhrase({ id: 'a', interval_days: 0, practice_again: false }, 'again', now),
    ).rejects.toThrow('Could not save your answer. That change is not allowed for this account.')
  })
})

describe('helpers', () => {
  it('filters on flagged or due', () => {
    expect(dueFilter('T')).toBe('practice_again.eq.true,next_review_at.lte.T')
  })
  it('moves the arrow keys around a group and wraps', () => {
    expect(arrowTarget('ArrowRight', 2, 3)).toBe(0)
    expect(arrowTarget('ArrowLeft', 0, 3)).toBe(2)
    expect(arrowTarget('Home', 2, 3)).toBe(0)
    expect(arrowTarget('End', 0, 3)).toBe(2)
    expect(arrowTarget('a', 0, 3)).toBeNull()
  })
  it('never shows a raw database message', () => {
    expect(friendlyMessage({ message: 'TypeError: Failed to fetch' })).toMatch(
      /could not be reached/,
    )
    expect(friendlyMessage({ message: 'JWT expired', code: 'PGRST301' })).toMatch(/expired/)
    expect(friendlyMessage({ message: 'relation "x" does not exist' })).toBe(
      'Something went wrong. Please try again.',
    )
  })
  it('searches the reading', () => {
    const row = {
      id: '1',
      target_lang: 'ja',
      english: 'x',
      natural_text: 'y',
      literal_text: 'z',
      gloss: [{ word: '駅', reading: 'えき', romaji: '', meaning: 'm', chunk: 0 }],
    } as unknown as PhraseRow
    expect(
      filterPhrases([row], { query: 'えき', practiceAgainOnly: false, lang: 'all' }),
    ).toHaveLength(1)
  })
})
