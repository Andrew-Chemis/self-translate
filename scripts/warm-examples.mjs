#!/usr/bin/env node
// Fills the server's example store: one POST /api/examples per phrase id and language, three at
// a time. A 429 is the per-IP limit (20 a minute by default): that call waits and retries once.
// Usage: node scripts/warm-examples.mjs <baseUrl> [--langs ja,es]
import { parseArgs } from 'node:util'
import { LANG_CODES } from '../shared/languages.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'

const USAGE = 'Usage: node scripts/warm-examples.mjs <baseUrl> [--langs ja,es]'
const CONCURRENCY = 3
const RATE_LIMIT_WAIT_MS = 15_000

let parsed
try {
  parsed = parseArgs({ allowPositionals: true, options: { langs: { type: 'string' } } })
} catch (err) {
  console.error(`${err.message}\n${USAGE}`)
  process.exit(2)
}
const [baseUrl] = parsed.positionals
if (!baseUrl) {
  console.error(USAGE)
  process.exit(2)
}
const langs = (parsed.values.langs ?? LANG_CODES.join(',')).split(',')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function warmOne(phraseId, targetLang) {
  const res = await fetch(new URL('/api/examples', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phraseId, targetLang }),
    signal: AbortSignal.timeout(60_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) return { ok: false, status: res.status, code: body.error?.code ?? body.code ?? '' }
  if (body.audio_failed) return { ok: false, status: res.status, code: 'audio_failed' }
  return { ok: true, status: res.status }
}

async function warm(phraseId, targetLang) {
  try {
    let outcome = await warmOne(phraseId, targetLang)
    if (outcome.status === 429 && outcome.code === 'rate_limited') {
      await sleep(RATE_LIMIT_WAIT_MS)
      outcome = await warmOne(phraseId, targetLang)
    }
    return outcome
  } catch (err) {
    return { ok: false, status: 0, code: err instanceof Error ? err.name : 'error' }
  }
}

const jobs = langs.flatMap((targetLang) =>
  SAMPLE_PHRASES.map((phrase) => ({ phraseId: phrase.id, targetLang })),
)
const results = []
let next = 0
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++]
      const outcome = await warm(job.phraseId, job.targetLang)
      results.push({ ...job, ...outcome })
      console.log(
        `${outcome.ok ? 'ok  ' : 'FAIL'} ${job.targetLang} ${job.phraseId}${outcome.ok ? '' : ` (${outcome.status} ${outcome.code})`}`,
      )
    }
  }),
)

const failed = results.filter((r) => !r.ok)
console.log(`\nWarmed ${results.length - failed.length} of ${results.length} examples.`)
if (failed.length > 0) {
  const byCode = {}
  for (const f of failed)
    byCode[`${f.status} ${f.code}`] = (byCode[`${f.status} ${f.code}`] ?? 0) + 1
  console.log(`Failed: ${JSON.stringify(byCode)}. Run it again to retry the failures.`)
  process.exit(1)
}
