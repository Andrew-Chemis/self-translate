#!/usr/bin/env node
// The deployed-commit gate: polls /api/health until its `commit` is the checkout's short SHA.
//   node scripts/check-deployed-commit.mjs <baseUrl> [--expected <sha>] [--timeout 120]
// Exits 1 when the deployed commit never matches, so a deploy that did not take cannot pass for one.
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Two short SHAs name the same commit when one is a prefix of the other. */
export const commitsMatch = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a !== '' &&
  b !== '' &&
  (a.startsWith(b) || b.startsWith(a))

/** Polls until the commit matches or `timeoutMs` passes; `{ ok, commit, attempts, error }`. */
export async function waitForCommit({
  base,
  expected,
  timeoutMs = 120_000,
  intervalMs = 5_000,
  fetchImpl = fetch,
  sleep = defaultSleep,
  now = Date.now,
}) {
  const t0 = now()
  let attempts = 0
  let commit = null
  let error = ''
  for (;;) {
    attempts++
    try {
      const res = await fetchImpl(`${base}/api/health`, { signal: AbortSignal.timeout(10_000) })
      const body = await res.json().catch(() => ({}))
      commit = body.commit ?? null
      error = res.ok || commit ? '' : `/api/health answered ${res.status}`
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
    if (commitsMatch(commit, expected)) return { ok: true, commit, attempts, error: '' }
    if (now() - t0 + intervalMs > timeoutMs) return { ok: false, commit, attempts, error }
    await sleep(intervalMs)
  }
}

export function failureMessage({ commit, error }, expected, seconds) {
  const seen = commit ? `reports commit ${commit}` : `gave no commit${error ? ` (${error})` : ''}`
  return `Deployed commit gate FAILED: /api/health ${seen}, the checkout is ${expected}, after ${seconds} s. The deploy did not take, or an older build is still serving; check the deployment, then rerun this script.`
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { expected: { type: 'string' }, timeout: { type: 'string', default: '120' } },
  })
  const [url] = positionals
  if (!url) {
    console.error(
      'Usage: node scripts/check-deployed-commit.mjs <baseUrl> [--expected <sha>] [--timeout 120]',
    )
    process.exit(2)
  }
  const expected =
    values.expected ??
    execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  const seconds = Number(values.timeout)
  const out = await waitForCommit({
    base: url.replace(/\/$/, ''),
    expected,
    timeoutMs: seconds * 1000,
  })
  if (!out.ok) {
    console.error(failureMessage(out, expected, seconds))
    process.exit(1)
  }
  console.log(
    `Deployed commit ${out.commit} matches the checkout (${out.attempts} poll${out.attempts === 1 ? '' : 's'}).`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
