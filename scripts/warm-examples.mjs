#!/usr/bin/env node
// Fills the server's example store: one POST /api/examples per phrase id and language,
// sequentially, with a short delay so the per-IP limit (20 a minute by default) is not hit.
// Usage: node scripts/warm-examples.mjs <baseUrl> [--delay-ms 3200] [--langs ja,es]
import { LANG_CODES } from '../shared/languages.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : fallback
}
const baseUrl = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!baseUrl) {
  console.error('Usage: node scripts/warm-examples.mjs <baseUrl> [--delay-ms 3200] [--langs ja,es]')
  process.exit(2)
}
const delayMs = Number(flag('--delay-ms', '3200'))
const langs = flag('--langs', LANG_CODES.join(',')).split(',')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function warmOne(phraseId, targetLang) {
  const res = await fetch(new URL('/api/examples', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phraseId, targetLang }),
    signal: AbortSignal.timeout(60_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) return { ok: false, status: res.status, code: body.code ?? body.error ?? '' }
  if (body.audio_failed) return { ok: false, status: res.status, code: 'audio_failed' }
  return { ok: true, status: res.status }
}

const results = []
let first = true
for (const targetLang of langs) {
  for (const phrase of SAMPLE_PHRASES) {
    if (!first) await sleep(delayMs)
    first = false
    let outcome
    try {
      outcome = await warmOne(phrase.id, targetLang)
      if (!outcome.ok && outcome.status === 429 && outcome.code === 'rate_limited') {
        await sleep(15_000)
        outcome = await warmOne(phrase.id, targetLang)
      }
    } catch (err) {
      outcome = { ok: false, status: 0, code: err instanceof Error ? err.name : 'error' }
    }
    results.push({ phraseId: phrase.id, targetLang, ...outcome })
    console.log(
      `${outcome.ok ? 'ok  ' : 'FAIL'} ${targetLang} ${phrase.id}${outcome.ok ? '' : ` (${outcome.status} ${outcome.code})`}`,
    )
  }
}

const failed = results.filter((r) => !r.ok)
console.log(`\nWarmed ${results.length - failed.length} of ${results.length} examples.`)
if (failed.length > 0) {
  const byCode = {}
  for (const f of failed)
    byCode[`${f.status} ${f.code}`] = (byCode[`${f.status} ${f.code}`] ?? 0) + 1
  console.log(`Failed: ${JSON.stringify(byCode)}. Run it again to retry the failures.`)
  process.exit(1)
}
