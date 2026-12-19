import { utcDay } from './time.ts'

/** A token bucket per client key, kept in this server instance's memory. */
interface IpLimiter {
  /** True when the request may go ahead. */
  take(ip: string): boolean
}

interface Bucket {
  tokens: number
  at: number
}

const SWEEP_ABOVE = 5000
const MAX_TRACKED = 50_000

export function createIpLimiter(perMinute: number, now: () => number = Date.now): IpLimiter {
  const buckets = new Map<string, Bucket>()
  const perMs = perMinute / 60_000

  const refill = (b: Bucket, t: number) => {
    b.tokens = Math.min(perMinute, b.tokens + (t - b.at) * perMs)
    b.at = t
  }

  return {
    take(ip) {
      if (perMinute <= 0) return true
      const t = now()
      if (buckets.size > SWEEP_ABOVE) {
        for (const [key, b] of buckets) {
          refill(b, t)
          if (b.tokens >= perMinute) buckets.delete(key)
        }
      }
      let b = buckets.get(ip)
      if (!b) {
        b = { tokens: perMinute, at: t }
        buckets.set(ip, b)
      }
      refill(b, t)
      if (b.tokens < 1) return false
      b.tokens -= 1
      return true
    },
  }
}

/** A per-client counter that resets each UTC day, kept in this server instance's memory. */
interface DailyIpCap {
  /** True when the request may go ahead. */
  take(ip: string): boolean
  /** Gives back one counted use after the work it paid for failed. */
  refund(ip: string): void
}

/**
 * Best-effort: each server instance counts on its own and forgets on restart, so the real ceiling
 * is the limit times the instances alive. The global daily caps stay the hard backstop.
 */
export function createDailyIpCap(limit: number, now: () => number = Date.now): DailyIpCap {
  let day = ''
  const counts = new Map<string, number>()
  return {
    take(ip) {
      if (limit <= 0) return true
      const today = utcDay(now())
      if (today !== day) {
        day = today
        counts.clear()
      }
      const n = counts.get(ip) ?? 0
      if (n >= limit) return false
      if (n === 0 && counts.size >= MAX_TRACKED) return true // stop tracking, never block
      counts.set(ip, n + 1)
      return true
    },
    refund(ip) {
      const n = counts.get(ip) ?? 0
      if (n > 0) counts.set(ip, n - 1)
    },
  }
}

/** Drops the port from CloudFront's `ip:port`; IPv6 may be bracketed or not, and always has one. */
function stripPort(value: string): string {
  const v = value.trim()
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(v)
  if (bracketed) return bracketed[1] ?? ''
  const colons = v.split(':').length - 1
  if (colons === 0) return v
  return v.slice(0, v.lastIndexOf(':')) // one colon is IPv4:port; more is IPv6:port
}

/**
 * The client address for per-IP limits. CloudFront's `cloudfront-viewer-address` first (port
 * removed), then the LAST x-forwarded-for entry, because CloudFront appends the viewer address
 * and anything before it is client-controlled. Requests with neither share one bucket.
 */
// TODO(verify-gen3): assumes the Amplify Gen 3 hosting edge is CloudFront, forwards
// `cloudfront-viewer-address` to the function and appends the viewer IP to x-forwarded-for.
export function clientIp(viewerAddress: string | undefined, forwardedFor?: string): string {
  const viewer = viewerAddress ? stripPort(viewerAddress) : ''
  if (viewer) return viewer
  const last = forwardedFor?.split(',').at(-1)?.trim()
  return last || 'unknown'
}
