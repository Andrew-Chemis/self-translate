import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRemoteStore } from '../src/lib/learnRemote.ts'
import { reviewPart } from '../src/lib/fsrs.ts'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../src/lib/backend.ts', () => ({
  backend: () => ({ from: mocks.from }),
}))

beforeEach(() => {
  mocks.from.mockReset()
})

describe('the signed-in store', () => {
  it('saves part states and sessions as upserts that name no owner', async () => {
    const upsert = vi.fn(async (_rows: unknown, _opts: unknown) => ({ data: null, error: null }))
    mocks.from.mockReturnValue({ upsert })
    const store = createRemoteStore()
    const state = reviewPart('ja:s:つ', null, 'again', new Date('2026-12-19T10:00:00Z'))
    await store.saveReviews([], [state], null)
    expect(mocks.from).toHaveBeenLastCalledWith('learner_parts')
    expect(upsert).toHaveBeenLastCalledWith([state], { onConflict: 'owner_id,part_id' })
    const day = { day: '2026-12-19', planned: 3, done: 1, seconds: 60, finished: false }
    await store.saveSession(day)
    expect(mocks.from).toHaveBeenLastCalledWith('daily_sessions')
    expect(upsert).toHaveBeenLastCalledWith(day, { onConflict: 'owner_id,day' })
    expect(JSON.stringify(upsert.mock.calls)).not.toContain('"owner_id":')
  })

  it("links a phrase's parts once, by id and position only", async () => {
    const upsert = vi.fn(async (_rows: unknown, _opts: unknown) => ({ data: null, error: null }))
    mocks.from.mockReturnValue({ upsert })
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
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert).toHaveBeenCalledWith([{ phrase_id: 'p1', position: 0, part_id: 'es:w:hola' }], {
      onConflict: 'owner_id,phrase_id,position',
      ignoreDuplicates: true,
    })
  })

  it('counts due words that a phrase still holds, with a head query', async () => {
    const lte = vi.fn(async () => ({ count: 3, error: null }))
    const like = vi.fn(() => ({ lte }))
    const eq = vi.fn(() => ({ like }))
    const select = vi.fn(() => ({ eq }))
    mocks.from.mockReturnValue({ select })
    expect(await createRemoteStore().dueCount('ja', new Date('2026-12-19T10:00:00Z'))).toBe(3)
    expect(mocks.from).toHaveBeenCalledWith('held_parts')
    expect(select).toHaveBeenCalledWith('part_id', { count: 'exact', head: true })
    expect(like).toHaveBeenCalledWith('part_id', 'ja:w:%')
  })
})
