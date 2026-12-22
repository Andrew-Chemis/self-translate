import { beforeEach, describe, expect, it, vi } from 'vitest'

const updates = vi.hoisted(() => [] as unknown[])
const row = vi.hoisted(() => ({
  id: 'p1',
  interval_days: 1,
  practice_again: false,
  next_review_at: null as string | null,
}))

vi.mock('../src/lib/backend.ts', () => ({
  backend: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: row, error: null }) }) }),
      update: (values: unknown) => {
        updates.push(values)
        return { eq: async () => ({ error: null }) }
      },
    }),
    rpc: async () => ({ error: null }),
  }),
}))

const { gradePhraseById } = await import('../src/lib/phrases.ts')
const NOW = new Date('2026-12-21T10:00:00Z')

describe('gradePhraseById', () => {
  beforeEach(() => {
    updates.length = 0
  })

  it('leaves the interval alone when a phrase is said again before it is due', async () => {
    row.next_review_at = '2026-12-23T10:00:00Z'
    await gradePhraseById('p1', 'got-it', NOW)
    expect(updates).toEqual([])
  })

  it('raises the interval when it is due, and brings a miss back at any time', async () => {
    row.next_review_at = '2026-12-20T10:00:00Z'
    await gradePhraseById('p1', 'got-it', NOW)
    row.next_review_at = '2026-12-23T10:00:00Z'
    await gradePhraseById('p1', 'again', NOW)
    expect(updates).toHaveLength(2)
  })
})
