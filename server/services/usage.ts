import type { Caps } from '../config.ts'
import { utcDay } from '../time.ts'

/** 'example' is the shared example budget, whichever of its caps was hit. */
type CapReason = 'user' | 'total' | 'anonymous' | 'example'

/** A cap that can refuse a request: a counter's reason, or the per-IP check limit. */
export type CapScope = CapReason | 'ip'

/** Each kind has its own counters and its own caps. */
export type UsageKind = 'sentence' | 'presign' | 'example' | 'check' | 'proof'

export interface UsageDecision {
  allowed: boolean
  reason?: CapReason | undefined
}

/** owner is null for an anonymous caller. */
export interface UsageStore {
  /** Checks the caps and, when `consume` is true and they allow, counts one use. */
  check(
    owner: string | null,
    caps: Caps,
    consume: boolean,
    kind?: UsageKind,
  ): Promise<UsageDecision>
  /** Gives one counted use back after the work it paid for failed. Never goes below zero. */
  refund(owner: string | null, kind?: UsageKind): Promise<void>
  /** Uses counted today for one owner. */
  usedToday(owner: string | null, kind?: UsageKind): Promise<number>
  /** Today's uses across everyone, per kind. */
  totalsToday(): Promise<Record<UsageKind, number>>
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
export function decide(
  counters: Counters,
  owner: string | null,
  caps: Caps,
  kind: UsageKind = 'sentence',
): UsageDecision {
  const decision = decideCaps(counters, owner, caps)
  return kind === 'example' && !decision.allowed ? { allowed: false, reason: 'example' } : decision
}

function decideCaps(counters: Counters, owner: string | null, caps: Caps): UsageDecision {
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

function emptyCounters(): Counters {
  return { total: 0, anonymous: 0, perUser: new Map() }
}

export class InMemoryUsageStore implements UsageStore {
  private day = ''
  private byKind = new Map<UsageKind, Counters>()

  private readonly today: () => string

  constructor(today: () => string = () => utcDay(Date.now())) {
    this.today = today
  }

  private counters(kind: UsageKind): Counters {
    const day = this.today()
    if (day !== this.day) {
      this.day = day
      this.byKind = new Map()
    }
    let c = this.byKind.get(kind)
    if (!c) {
      c = emptyCounters()
      this.byKind.set(kind, c)
    }
    return c
  }

  async check(
    owner: string | null,
    caps: Caps,
    consume: boolean,
    kind: UsageKind = 'sentence',
  ): Promise<UsageDecision> {
    const counters = this.counters(kind)
    const decision = decide(counters, owner, caps, kind)
    if (decision.allowed && consume) {
      counters.total += 1
      if (owner === null) counters.anonymous += 1
      else counters.perUser.set(owner, (counters.perUser.get(owner) ?? 0) + 1)
    }
    return decision
  }

  async refund(owner: string | null, kind: UsageKind = 'sentence'): Promise<void> {
    const counters = this.counters(kind)
    const own = owner === null ? counters.anonymous : (counters.perUser.get(owner) ?? 0)
    if (own <= 0) return
    counters.total = Math.max(0, counters.total - 1)
    if (owner === null) counters.anonymous = own - 1
    else counters.perUser.set(owner, own - 1)
  }

  async usedToday(owner: string | null, kind: UsageKind = 'sentence'): Promise<number> {
    const counters = this.counters(kind)
    return owner === null ? counters.anonymous : (counters.perUser.get(owner) ?? 0)
  }

  async totalsToday(): Promise<Record<UsageKind, number>> {
    const sum = (kind: UsageKind) => this.counters(kind).total
    return {
      sentence: sum('sentence'),
      presign: sum('presign'),
      example: sum('example'),
      check: sum('check'),
      proof: sum('proof'),
    }
  }
}

export const CAP_MESSAGES: Record<CapScope, string> = {
  user: 'You have reached your daily limit of phrases. It resets at midnight UTC; come back tomorrow.',
  total:
    'The app has reached its daily limit for everyone. It resets at midnight UTC; please try again tomorrow.',
  anonymous:
    'The free try-it limit for today has been used up. Create a free account to keep practising, or come back tomorrow.',
  example:
    "Today's shared examples are used up, so no new one can be made. Create a free account to translate your own sentences, or come back tomorrow.",
  ip: 'You have used the free tries for today from this connection. Sign in or try again tomorrow.',
}
