// One way to call the deployed API from the owner-run scripts: a per-minute 429 waits and retries, a
// cap is reported as capped, and neither is a failure of the app.
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Backoff before retry 1, 2 and 3 after a 429 `rate_limited`. */
export const RETRY_WAITS_MS = [15_000, 30_000, 60_000]

/** A daily usage cap (`cap_ip`, `cap_example`, `cap_total` and the like), as opposed to the per-minute limiter. */
export const isCapCode = (code) => typeof code === 'string' && code.startsWith('cap_')

/** The error code of an API error body, or ''. */
const codeOf = (body) => body?.error?.code ?? body?.code ?? ''

/**
 * Runs `attempt()` (which returns `{ status, code }` plus anything else) and repeats it after each wait
 * while the answer is 429 `rate_limited`. A cap is never retried. `retries` on the result counts the waits taken.
 */
export async function retryRateLimited(
  attempt,
  { waits = RETRY_WAITS_MS, sleep = defaultSleep } = {},
) {
  let retries = 0
  for (;;) {
    const out = await attempt()
    const limited = out.status === 429 && out.code === 'rate_limited'
    if (!limited || retries >= waits.length) return { ...out, retries, rateLimited: limited }
    await sleep(waits[retries++])
  }
}

/**
 * POSTs JSON and returns `{ ok, status, code, body, ms, retries, capped, rateLimited }` (`ms` is the last attempt only); it throws only on a
 * network failure or a timeout. `capped` is a 429 with a `cap_*` code, `rateLimited` means the retries ran out.
 */
export async function postJson(base, path, payload, opts = {}) {
  const { fetchImpl = fetch, timeoutMs = 70_000 } = opts
  const out = await retryRateLimited(async () => {
    const t0 = performance.now()
    const res = await fetchImpl(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const body = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, code: codeOf(body), body, ms: performance.now() - t0 }
  }, opts)
  return { ...out, capped: out.status === 429 && isCapCode(out.code) }
}
