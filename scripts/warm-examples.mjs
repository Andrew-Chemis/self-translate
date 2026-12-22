#!/usr/bin/env node
// Fills the server's example store: one POST /api/examples per phrase id and language, three at
// a time. A per-minute 429 waits and retries up to three times (scripts/lib/http.mjs); a daily cap
// is reported as capped, not as a failure.
// Usage: node scripts/warm-examples.mjs <baseUrl> [--langs ja,es,it] [--check-samples --max-usd <n>]
// Exit codes: 0 every example warmed with audio; 1 a failure or an example ending audio_failed
// (the ids are listed); 2 usage; 3 only caps stopped some examples (rerun after the cap resets).
// --check-samples is paid and opt-in: it submits each warmed example's natural text to /api/check as
// the learner's answer against the English and writes docs/sample-quality.md (see docs/deploy.md).
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { LANG_CODES } from '../shared/languages.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'
import { ROOT } from './lib/repo.mjs'
import { postJson } from './lib/http.mjs'
import {
  SAMPLE_QUALITY_FILE,
  flagged,
  mergeRows,
  parseSampleQuality,
  renderSampleQuality,
} from './lib/sample-quality.mjs'

const USAGE =
  'Usage: node scripts/warm-examples.mjs <baseUrl> [--langs ja,es,it] [--check-samples --max-usd <n>]'
const CONCURRENCY = 3
export const CHECK_PACE_MS = 3300
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Turns one /api/examples answer into a warm outcome. */
export function outcomeOf(res) {
  if (res.capped) return { ok: false, capped: true, status: res.status, code: res.code }
  if (!res.ok) return { ok: false, status: res.status, code: res.code }
  if (res.body.audio_failed) return { ok: false, status: res.status, code: 'audio_failed' }
  return { ok: true, status: res.status, natural: res.body.natural }
}

/** What the run adds up to. `results` carry `{ targetLang, phraseId, ok, capped, code }`; `total` is every example expected. */
const nameOf = (r) => `${r.targetLang}:${r.phraseId}`

export function summarizeWarm(results, total) {
  const name = nameOf
  const warmed = results.filter((r) => r.ok).length
  const audioFailed = results.filter((r) => r.code === 'audio_failed').map(name)
  const capped = results.filter((r) => r.capped).map(name)
  const failed = results.filter((r) => !r.ok && !r.capped && r.code !== 'audio_failed')
  let code = 0
  if (audioFailed.length > 0 || failed.length > 0) code = 1
  else if (capped.length > 0) code = 3
  else if (warmed < total) code = 1
  return { warmed, total, audioFailed, capped, failed, code }
}

function warmLabel(o) {
  if (o.ok) return 'ok  '
  return o.capped ? 'CAP ' : 'FAIL'
}

const warmNote = (o) => (o.ok ? '' : ` (${o.status} ${o.code})`)

async function warm(base, phraseId, targetLang) {
  try {
    return outcomeOf(
      await postJson(base, '/api/examples', { phraseId, targetLang }, { timeoutMs: 60_000 }),
    )
  } catch (err) {
    return { ok: false, status: 0, code: err instanceof Error ? err.name : 'error' }
  }
}

/** Dollars for `n` checks on this model, without the recording that server/costs.ts counts in a spoken check. */
export async function estimateChecks(modelId, n) {
  const costs = await import('../server/costs.ts')
  const recording = costs.TYPICAL_CHECK.recordingSeconds * costs.TRANSCRIBE_STREAMING_USD_PER_SECOND
  return n * Math.max(0, (costs.estimateCostPerCheck(modelId) ?? 0) - recording)
}

function readExisting() {
  try {
    return parseSampleQuality(readFileSync(ROOT + SAMPLE_QUALITY_FILE, 'utf8')).rows
  } catch {
    return []
  }
}

/** Unchecked examples first, then the oldest check, phrases outer and languages inner so a capped run covers every language. */
export function checkOrder(examples, existing) {
  const seen = new Map(existing.map((r) => [`${r.lang}:${r.id}`, r.date]))
  const rank = (e) => seen.get(`${e.targetLang}:${e.phraseId}`) ?? ''
  return examples
    .map((e, i) => ({ e, i, r: rank(e) }))
    .toSorted((a, b) => a.r.localeCompare(b.r) || a.i - b.i)
    .map((x) => x.e)
}

async function checkSamples(base, examples, modelId, date) {
  const existing = readExisting()
  const fresh = []
  let stopped = ''
  for (const e of checkOrder(examples, existing)) {
    let res
    try {
      res = await postJson(base, '/api/check', {
        english: e.english,
        transcript: e.natural,
        lang: e.targetLang,
      })
    } catch (err) {
      console.error(`check ${e.targetLang} ${e.phraseId}: ${err.message}`)
      await sleep(CHECK_PACE_MS)
      continue
    }
    if (res.capped) {
      stopped = res.code
      console.log(
        `CAPPED ${res.code}: stopped after ${fresh.length} checks; rerun later for the rest.`,
      )
      break
    }
    if (!res.ok) {
      console.error(`check ${e.targetLang} ${e.phraseId}: ${res.status} ${res.code}`)
    } else {
      const row = {
        lang: e.targetLang,
        id: e.phraseId,
        english: e.english,
        natural: e.natural,
        verdict: res.body.verdict,
        back: res.body.back_translation,
        date,
      }
      fresh.push(row)
      console.log(
        `${row.verdict === 'correct' ? 'ok  ' : 'FLAG'} ${row.lang} ${row.id} ${row.verdict}`,
      )
    }
    await sleep(CHECK_PACE_MS)
  }
  const rows = mergeRows(existing, fresh)
  const total = SAMPLE_PHRASES.length * LANG_CODES.length
  writeFileSync(
    ROOT + SAMPLE_QUALITY_FILE,
    renderSampleQuality({ date, url: base, modelId, rows, total }),
  )
  const bad = flagged(fresh)
  console.log(
    `\nChecked ${fresh.length} examples${stopped ? ` (stopped at ${stopped})` : ''}; ${bad.length} flagged; wrote ${SAMPLE_QUALITY_FILE} (${rows.length} of ${total} examples on record).`,
  )
  return bad.length
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        langs: { type: 'string' },
        'check-samples': { type: 'boolean' },
        'max-usd': { type: 'string' },
      },
    })
  } catch (err) {
    console.error(`${err.message}\n${USAGE}`)
    process.exit(2)
  }
  const [rawUrl] = parsed.positionals
  if (!rawUrl) {
    console.error(USAGE)
    process.exit(2)
  }
  const base = rawUrl.replace(/\/$/, '')
  const langs = (parsed.values.langs ?? LANG_CODES.join(',')).split(',')
  const wantChecks = Boolean(parsed.values['check-samples'])
  if (wantChecks && parsed.values['max-usd'] === undefined) {
    console.error(`--check-samples spends real money and needs --max-usd <n>.\n${USAGE}`)
    process.exit(2)
  }
  const jobs = langs.flatMap((targetLang) =>
    SAMPLE_PHRASES.map((phrase) => ({ phraseId: phrase.id, targetLang, english: phrase.english })),
  )

  let modelId = null
  if (wantChecks) {
    const health = await (await fetch(`${base}/api/health`)).json()
    modelId = health.services?.bedrock?.modelId
    const n = Math.min(jobs.length, 30)
    const estimate = await estimateChecks(modelId, n)
    console.log(
      `--check-samples: up to ${n} checks on ${modelId} (the anonymous cap is 30 a day per IP): estimated $${estimate.toFixed(3)} (limit ${parsed.values['max-usd']}), about ${Math.round((n * CHECK_PACE_MS) / 60000)} minutes.`,
    )
    if (estimate > Number(parsed.values['max-usd'])) {
      console.error('The estimate is over --max-usd. Raise it to run anyway.')
      process.exit(1)
    }
  }

  const results = []
  let next = 0
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++]
        const outcome = await warm(base, job.phraseId, job.targetLang)
        results.push({ ...job, ...outcome })
        console.log(`${warmLabel(outcome)} ${job.targetLang} ${job.phraseId}${warmNote(outcome)}`)
      }
    }),
  )

  const summary = summarizeWarm(results, jobs.length)
  console.log(`\nWarmed ${summary.warmed} of ${summary.total} examples.`)
  if (summary.audioFailed.length > 0)
    console.log(`Audio failed (${summary.audioFailed.length}): ${summary.audioFailed.join(', ')}`)
  if (summary.failed.length > 0) {
    const byCode = {}
    for (const f of summary.failed)
      byCode[`${f.status} ${f.code}`] = (byCode[`${f.status} ${f.code}`] ?? 0) + 1
    console.log(`Failed: ${JSON.stringify(byCode)}.`)
  }
  if (summary.capped.length > 0)
    console.log(
      `Capped, not failed (${summary.capped.length}): ${summary.capped.join(', ')}. A usage cap stopped these; rerun after it resets.`,
    )
  if (summary.code === 1) console.log('Run it again to retry the failures.')

  let flaggedCount = 0
  if (wantChecks) {
    const examples = results.filter((r) => r.ok && r.natural)
    flaggedCount = await checkSamples(
      base,
      examples,
      modelId,
      new Date().toISOString().slice(0, 10),
    )
  }
  process.exit(summary.code === 0 && flaggedCount > 0 ? 1 : summary.code)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
