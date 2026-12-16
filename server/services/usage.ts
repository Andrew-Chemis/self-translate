import type { Caps } from '../config.ts'

export type CapReason = 'user' | 'total' | 'anonymous'

export interface UsageDecision {
  allowed: boolean
  reason?: CapReason
}

/** owner is null for an anonymous caller. */
export interface UsageStore {
  /** Checks the caps and, when `consume` is true and they allow, counts one use. */
  check(owner: string | null, caps: Caps, consume: boolean): Promise<UsageDecision>
}

interface Counters {
  total: number
  anonymous: number
  perUser: Map<string, number>
}

/**
 * Reference implementation of the cap rules. The SQL function `consume_usage`
 * implements the same rules atomically against `usage_daily`.
 */
export function decide(counters: Counters, owner: string | null, caps: Caps): UsageDecision {
  if (counters.total >= caps.total) return { allowed: false, reason: 'total' }
  if (owner === null) {
    return counters.anonymous >= caps.anonymous
      ? { allowed: false, reason: 'anonymous' }
      : { allowed: true }
  }
  return (counters.perUser.get(owner) ?? 0) >= caps.perUser
    ? { allowed: false, reason: 'user' }
    : { allowed: true }
}

export class InMemoryUsageStore implements UsageStore {
  private day = ''
  private counters: Counters = { total: 0, anonymous: 0, perUser: new Map() }

  private readonly today: () => string

  constructor(today: () => string = () => new Date().toISOString().slice(0, 10)) {
    this.today = today
  }

  async check(owner: string | null, caps: Caps, consume: boolean): Promise<UsageDecision> {
    const day = this.today()
    if (day !== this.day) {
      this.day = day
      this.counters = { total: 0, anonymous: 0, perUser: new Map() }
    }
    const decision = decide(this.counters, owner, caps)
    if (decision.allowed && consume) {
      this.counters.total += 1
      if (owner === null) this.counters.anonymous += 1
      else this.counters.perUser.set(owner, (this.counters.perUser.get(owner) ?? 0) + 1)
    }
    return decision
  }
}

export const CAP_MESSAGES: Record<CapReason, string> = {
  user: 'You have reached your daily limit of phrases. It resets at midnight UTC; come back tomorrow.',
  total:
    'The app has reached its daily limit for everyone. It resets at midnight UTC; please try again tomorrow.',
  anonymous:
    'The free try-it limit for today has been used up. Sign in to keep practising, or come back tomorrow.',
}
