import { describe, expect, it } from 'vitest'
import { clientIp, createIpLimiter } from '../server/rateLimit.ts'

describe('createIpLimiter', () => {
  it('lets a burst up to the limit through, then refuses', () => {
    let now = 0
    const l = createIpLimiter(3, () => now)
    expect([l.take('a'), l.take('a'), l.take('a'), l.take('a')]).toEqual([true, true, true, false])
    expect(l.take('b')).toBe(true)
  })

  it('refills at the per-minute rate', () => {
    let now = 0
    const l = createIpLimiter(6, () => now)
    for (let i = 0; i < 6; i++) l.take('a')
    expect(l.take('a')).toBe(false)
    now = 10_000
    expect(l.take('a')).toBe(true)
    expect(l.take('a')).toBe(false)
    now = 70_000
    for (let i = 0; i < 6; i++) expect(l.take('a')).toBe(true)
    expect(l.take('a')).toBe(false)
  })

  it('is off at 0', () => {
    const l = createIpLimiter(0)
    for (let i = 0; i < 100; i++) expect(l.take('a')).toBe(true)
  })

  it('forgets idle clients once the table is large', () => {
    let now = 0
    const l = createIpLimiter(2, () => now)
    for (let i = 0; i < 5100; i++) l.take(`ip${i}`)
    now = 120_000
    expect(l.take('fresh')).toBe(true)
  })
})

describe('clientIp', () => {
  it('takes the first x-forwarded-for entry', () => {
    expect(clientIp('203.0.113.9, 10.0.0.1')).toBe('203.0.113.9')
    expect(clientIp(' 203.0.113.9 ')).toBe('203.0.113.9')
  })
  it('shares one bucket when the header is missing or empty', () => {
    expect(clientIp(undefined)).toBe('unknown')
    expect(clientIp('')).toBe('unknown')
  })
})
