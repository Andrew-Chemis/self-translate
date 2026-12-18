import { describe, expect, it } from 'vitest'
import { clientIp, createDailyIpCap, createIpLimiter } from '../server/rateLimit.ts'

describe('createIpLimiter', () => {
  it('lets a burst up to the limit through, then refuses', () => {
    const now = 0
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
  it('prefers cloudfront-viewer-address and strips the port', () => {
    expect(clientIp('203.0.113.9:46532', '198.51.100.1')).toBe('203.0.113.9')
    expect(clientIp('[2001:db8::1]:46532')).toBe('2001:db8::1')
    expect(clientIp('2001:db8::1:46532')).toBe('2001:db8::1')
    expect(clientIp('203.0.113.9')).toBe('203.0.113.9')
  })
  it('falls back to the last x-forwarded-for entry, the one CloudFront appended', () => {
    expect(clientIp(undefined, '6.6.6.6, 203.0.113.9')).toBe('203.0.113.9')
    expect(clientIp(undefined, ' 203.0.113.9 ')).toBe('203.0.113.9')
    expect(clientIp('', '1.1.1.1, 2.2.2.2')).toBe('2.2.2.2')
  })
  it('shares one bucket when both headers are missing or empty', () => {
    expect(clientIp(undefined, undefined)).toBe('unknown')
    expect(clientIp('', '')).toBe('unknown')
  })
})

describe('createDailyIpCap', () => {
  it('allows up to the limit per client, then refuses until the next UTC day', () => {
    let now = Date.parse('2026-12-17T10:00:00Z')
    const cap = createDailyIpCap(2, () => now)
    expect([cap.take('a'), cap.take('a'), cap.take('a')]).toEqual([true, true, false])
    expect(cap.take('b')).toBe(true)
    now = Date.parse('2026-12-18T00:00:01Z')
    expect(cap.take('a')).toBe(true)
  })
  it('is off at 0', () => {
    const cap = createDailyIpCap(0)
    for (let i = 0; i < 100; i++) expect(cap.take('a')).toBe(true)
  })
})
