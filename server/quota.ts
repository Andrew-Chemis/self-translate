import type { Caps } from './config.ts'
import { ApiError } from './errors.ts'
import { CAP_MESSAGES, type CapScope, type UsageKind, type UsageStore } from './services/usage.ts'

/** One structured line per cap hit: which counter and which cap, never who. */
export function throwCap(kind: UsageKind, scope: CapScope): never {
  console.warn(JSON.stringify({ event: 'cap_hit', kind, scope }))
  throw new ApiError(`cap_${scope}`, 429, CAP_MESSAGES[scope])
}

/** Whose slot of which counter, against which caps. */
export interface QuotaSpec {
  owner: string | null
  caps: Caps
  kind: UsageKind
}

/** Counts one use against the caps, or throws the cap's 429. `consume: false` only checks. */
export async function charge(
  usage: UsageStore,
  { owner, caps, kind }: QuotaSpec,
  opts: { consume?: boolean } = {},
): Promise<void> {
  const d = await usage.check(owner, caps, opts.consume ?? true, kind)
  if (!d.allowed && d.reason) throwCap(kind, d.reason)
}

/**
 * Charges a slot, runs `work`, and gives the slot back when it throws. A refused sentence still
 * cost a model call, so a 'refused' error keeps the charge. `refund()` gives the slot back on a
 * soft failure and is safe to call more than once.
 */
export async function withQuota<T>(
  usage: UsageStore,
  spec: QuotaSpec,
  work: (slot: { refund(): Promise<void> }) => Promise<T>,
): Promise<T> {
  await charge(usage, spec)
  let refunded = false
  const refund = async () => {
    if (refunded) return
    refunded = true
    await usage.refund(spec.owner, spec.kind)
  }
  try {
    return await work({ refund })
  } catch (err) {
    if (!(err instanceof ApiError && err.code === 'refused')) await refund()
    throw err
  }
}
