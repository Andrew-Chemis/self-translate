/** A token bucket per client key, kept in this server instance's memory. */
export interface IpLimiter {
  /** True when the request may go ahead. */
  take(ip: string): boolean
}

interface Bucket {
  tokens: number
  at: number
}

const SWEEP_ABOVE = 5000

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

/** The first entry of x-forwarded-for; requests without the header share one bucket. */
export function clientIp(forwardedFor: string | undefined): string {
  const first = forwardedFor?.split(',')[0]?.trim()
  return first || 'unknown'
}
