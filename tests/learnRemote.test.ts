import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRemoteStore } from '../src/lib/learnRemote.ts'
import { reviewPart } from '../src/lib/fsrs.ts'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../src/lib/backend.ts', () => ({
  backend: () => ({ rpc: mocks.rpc, from: mocks.from }),
}))

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.from.mockReset()
})

describe('the signed-in store', () => {
  it('saves part states and sessions through the functions, never a key-column upsert', async () => {
    const store = createRemoteStore()
    const state = reviewPart('ja:s:つ', null, 'again', new Date('2026-12-19T10:00:00Z'))
    await store.saveReviews([], [state], null)
    expect(mocks.rpc).toHaveBeenCalledWith('save_part_states', { p_states: [state] })
    await store.saveSession({
      day: '2026-12-19',
      planned: 3,
      done: 1,
      seconds: 60,
      finished: false,
    })
    expect(mocks.rpc).toHaveBeenCalledWith('save_daily_session', {
      p_day: '2026-12-19',
      p_planned: 3,
      p_done: 1,
      p_seconds: 60,
      p_finished: false,
    })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('registers parts without a reading or meaning, once per phrase', async () => {
    const store = createRemoteStore()
    const part = {
      id: 'es:w:hola',
      lang: 'es' as const,
      kind: 'word' as const,
      surface: 'hola',
      reading: 'x',
      meaning: 'y',
      position: 0,
      wordIndex: 0,
    }
    await store.saveReviews([], [], { key: 'p1', parts: [part] })
    await store.saveReviews([], [], { key: 'p1', parts: [part] })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    const body = mocks.rpc.mock.calls[0]?.[1] as { p_parts: Array<Record<string, unknown>> }
    expect(body.p_parts[0]).not.toHaveProperty('reading')
    expect(body.p_parts[0]).not.toHaveProperty('meaning')
  })

  it('counts due parts with a head query that needs a phrase', async () => {
    const lte = vi.fn(async () => ({ count: 3, error: null }))
    const eq = vi.fn(() => ({ lte }))
    const select = vi.fn(() => ({ eq }))
    mocks.from.mockReturnValue({ select })
    expect(await createRemoteStore().dueCount('ja', new Date('2026-12-19T10:00:00Z'))).toBe(3)
    expect(select).toHaveBeenCalledWith(expect.stringContaining('phrase_parts!inner'), {
      count: 'exact',
      head: true,
    })
  })
})
