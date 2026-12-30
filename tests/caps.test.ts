import { describe, expect, it } from 'vitest'
import { loadConfig } from '../server/config.ts'
import { InMemoryUsageStore, decide } from '../server/services/usage.ts'

const caps = { perUser: 2, total: 5, anonymous: 3 }

describe('decide', () => {
  const empty = () => ({ total: 0, anonymous: 0, perUser: new Map<string, number>() })

  it('allows under every cap', () => {
    expect(decide(empty(), 'u1', caps)).toEqual({ allowed: true })
    expect(decide(empty(), null, caps)).toEqual({ allowed: true })
  })

  it('blocks a user at the per-user cap', () => {
    const c = { ...empty(), perUser: new Map([['u1', 2]]) }
    expect(decide(c, 'u1', caps)).toEqual({ allowed: false, reason: 'user' })
    expect(decide(c, 'u2', caps)).toEqual({ allowed: true })
  })

  it('blocks anonymous callers at the anonymous cap only', () => {
    const c = { ...empty(), anonymous: 3, total: 3 }
    expect(decide(c, null, caps)).toEqual({ allowed: false, reason: 'anonymous' })
    expect(decide(c, 'u1', caps)).toEqual({ allowed: true })
  })

  it('applies the global cap to everyone and reports it first', () => {
    const c = { ...empty(), total: 5, anonymous: 3, perUser: new Map([['u1', 2]]) }
    expect(decide(c, 'u1', caps)).toEqual({ allowed: false, reason: 'total' })
    expect(decide(c, null, caps)).toEqual({ allowed: false, reason: 'total' })
  })
})

describe('InMemoryUsageStore', () => {
  it('counts only when asked to consume', async () => {
    const store = new InMemoryUsageStore(() => '2026-12-16')
    for (let i = 0; i < 5; i++) await store.check('u1', caps, false)
    expect(await store.check('u1', caps, true)).toEqual({ allowed: true })
    expect(await store.check('u1', caps, true)).toEqual({ allowed: true })
    expect(await store.check('u1', caps, true)).toEqual({ allowed: false, reason: 'user' })
    expect(await store.check('u1', caps, false)).toEqual({ allowed: false, reason: 'user' })
  })

  it('stops everyone once the total is spent', async () => {
    const store = new InMemoryUsageStore(() => '2026-12-16')
    await store.check('a', caps, true)
    await store.check('a', caps, true)
    await store.check('b', caps, true)
    await store.check('b', caps, true)
    await store.check(null, caps, true)
    expect(await store.check('c', caps, true)).toEqual({ allowed: false, reason: 'total' })
  })

  it('resets on a new UTC day', async () => {
    let day = '2026-12-16'
    const store = new InMemoryUsageStore(() => day)
    await store.check('u1', caps, true)
    await store.check('u1', caps, true)
    expect((await store.check('u1', caps, true)).allowed).toBe(false)
    day = '2026-12-17'
    expect((await store.check('u1', caps, true)).allowed).toBe(true)
  })
})

describe('kinds, refunds and usedToday', () => {
  it('keeps a separate count per kind', async () => {
    const store = new InMemoryUsageStore(() => '2026-12-16')
    await store.check('u1', caps, true, 'presign')
    await store.check('u1', caps, true, 'presign')
    expect((await store.check('u1', caps, true, 'presign')).allowed).toBe(false)
    expect((await store.check('u1', caps, true)).allowed).toBe(true)
    expect(await store.usedToday('u1', 'presign')).toBe(2)
    expect(await store.usedToday('u1')).toBe(1)
  })

  it('refunds a slot and never goes below zero', async () => {
    const store = new InMemoryUsageStore(() => '2026-12-16')
    await store.check('u1', caps, true)
    await store.check(null, caps, true)
    await store.refund('u1')
    await store.refund('u1')
    expect(await store.usedToday('u1')).toBe(0)
    expect(await store.usedToday(null)).toBe(1)
    await store.refund(null)
    expect(await store.usedToday(null)).toBe(0)
  })

  it('frees the global total when a slot is refunded', async () => {
    const store = new InMemoryUsageStore(() => '2026-12-16')
    const tiny = { perUser: 5, total: 1, anonymous: 5 }
    await store.check('u1', tiny, true)
    expect((await store.check('u2', tiny, true)).reason).toBe('total')
    await store.refund('u1')
    expect((await store.check('u2', tiny, true)).allowed).toBe(true)
  })
})

describe('loadConfig', () => {
  it('uses the documented defaults', () => {
    const c = loadConfig({})
    expect(c.caps).toEqual({ perUser: 30, total: 600, anonymous: 150 })
    expect(c.presignCaps).toEqual({ perUser: 60, total: 1200, anonymous: 300 })
    expect(c.presignExpirySeconds).toBe(60)
    expect(c.modelId).toBe('anthropic.claude-haiku-5-5')
    expect(c.region).toBe('us-west-2')
  })

  it('reads overrides and ignores junk', () => {
    const c = loadConfig({
      CAP_PER_USER_DAILY: '5',
      CAP_TOTAL_DAILY: 'abc',
      CAP_ANONYMOUS_DAILY: '-1',
      TRANSLATE_MODEL_ID: 'anthropic.other',
      AWS_REGION: 'us-east-2',
      PRESIGN_EXPIRY_SECONDS: '9999',
    })
    expect(c.caps).toEqual({ perUser: 5, total: 600, anonymous: 150 })
    expect(c.modelId).toBe('anthropic.other')
    expect(c.region).toBe('us-east-2')
    expect(c.presignExpirySeconds).toBe(60)
  })
})

describe('caps outside production', () => {
  it('are low by default, and a variable still sets them', () => {
    const preview = loadConfig({ AMPLIFY_ENVIRONMENT_NAME: 'preview', CAP_TOTAL_DAILY: '50' })
    expect(preview.caps).toEqual({ perUser: 20, total: 50, anonymous: 20 })
    expect(preview.exampleCaps.total).toBe(20)
    const production = loadConfig({ AMPLIFY_ENVIRONMENT_NAME: 'production' })
    expect(production).toEqual(loadConfig({}))
  })
})
