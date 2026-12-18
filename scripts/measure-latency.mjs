#!/usr/bin/env node
// Measures the response time of the three calls a visitor waits for, against a deployed app, and
// writes docs/latency.md. 10 cached examples, 10 typed translations and 10 typed Say it checks, one
// request every 3.3 s so the per-IP limit of 20 a minute is never reached.
//   node scripts/measure-latency.mjs --url https://<app URL> [--n 10] [--max-usd 0.02]
// Spends real AWS money: it prints its estimate first and refuses to run over --max-usd. Times are
// wall-clock from a Node fetch to the end of the JSON body, from one network location.
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'

export const PACE_MS = 3300
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Nearest-rank percentile of a list of numbers. */
export function percentile(values, p) {
  const sorted = values.toSorted((a, b) => a - b)
  if (sorted.length === 0) return null
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)]
}

const secs = (ms) => (ms === null ? 'n/a' : `${(ms / 1000).toFixed(2)} s`)

export function renderMarkdown({ date, url, modelId, n, results }) {
  return [
    '# Published latency',
    '',
    `Run date: ${date}`,
    '',
    `App: ${url}. Model: ${modelId ?? 'unknown'}. ${n} requests of each kind, one every ${PACE_MS / 1000} s, from one network location with a Node fetch. The first example request of a day may be a cache miss, and the first request after idle includes a cold start; neither is removed from the figures.`,
    '',
    '| Call | Requests | Failed | p50 | p95 | Slowest |',
    '| --- | --- | --- | --- | --- | --- |',
    ...results.map(
      (r) =>
        `| ${r.name} | ${r.times.length + r.failed} | ${r.failed} | ${secs(percentile(r.times, 50))} | ${secs(percentile(r.times, 95))} | ${secs(Math.max(...r.times, 0) || null)} |`,
    ),
    ...results
      .filter((r) => r.capped)
      .map(
        (r) =>
          `${r.name} stopped at a usage cap (${r.capped}); run it from a fresh network or the next UTC day.\n`,
      ),
    '',
    'With 10 requests the p95 is the slowest or second slowest request, so read it as a rough bound.',
    '',
  ].join('\n')
}

async function timed(base, path, body) {
  const t0 = performance.now()
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(70_000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${path} ${res.status} ${json.error?.code ?? ''}`)
  return { ms: performance.now() - t0, json }
}

const SENTENCES = [
  'I need a glass of water.',
  'The train is late today.',
  'Where can I buy a ticket?',
  'It is very hot outside.',
  'I forgot my umbrella.',
  'Please close the door.',
  'We have two children.',
  'The coffee is too cold.',
  'She likes to read before bed.',
  'My brother works at a bank.',
]

async function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      n: { type: 'string', default: '10' },
      'max-usd': { type: 'string', default: '0.02' },
    },
  })
  if (!values.url) {
    console.error(
      'usage: node scripts/measure-latency.mjs --url https://<app URL> [--n 10] [--max-usd 0.02]',
    )
    process.exit(2)
  }
  const base = values.url.replace(/\/$/, '')
  const n = Math.min(Number(values.n), SENTENCES.length)
  const health = await (await fetch(`${base}/api/health`)).json()
  const modelId = health.services?.bedrock?.modelId
  const costs = await import('../server/costs.ts')
  const sentence = costs.estimateCostPerSentence(modelId)
  const recording =
    costs.TYPICAL_SENTENCE.recordingSeconds * costs.TRANSCRIBE_STREAMING_USD_PER_SECOND
  const checkRec = costs.TYPICAL_CHECK.recordingSeconds * costs.TRANSCRIBE_STREAMING_USD_PER_SECOND
  const estimate =
    n *
    (sentence.perSentenceUsd - recording + (costs.estimateCostPerCheck(modelId) ?? 0) - checkRec)
  console.log(
    `${n} examples, ${n} translations, ${n} checks on ${modelId}: estimated $${estimate.toFixed(3)} (limit ${values['max-usd']}), about ${Math.round((n * 3 * PACE_MS) / 60000)} minutes.`,
  )
  if (estimate > Number(values['max-usd'])) {
    console.error('The estimate is over --max-usd. Raise it to run anyway.')
    process.exit(1)
  }
  const { SAMPLE_PHRASES } = await import('../shared/phrases.ts')
  const calls = [
    [
      'Example (stored)',
      (i) => ['/api/examples', { phraseId: SAMPLE_PHRASES[i].id, targetLang: 'ja' }],
    ],
    [
      'Translate a typed sentence',
      (i) => ['/api/phrases', { english: SENTENCES[i], targetLang: 'ja' }],
    ],
    [
      'Say it meaning check',
      (i) => ['/api/check', { english: SENTENCES[i], transcript: SENTENCES[i], lang: 'es' }],
    ],
  ]
  const results = []
  for (const [name, build] of calls) {
    const r = { name, times: [], failed: 0 }
    for (let i = 0; i < n; i++) {
      try {
        r.times.push((await timed(base, ...build(i))).ms)
      } catch (err) {
        r.failed++
        console.error(err.message)
        // A daily cap will refuse the rest too; record it instead of spending the pacing time.
        if (/cap_/.test(err.message)) {
          r.capped = err.message
          break
        }
      }
      await sleep(PACE_MS)
    }
    results.push(r)
    console.log(
      `${name}: p50 ${secs(percentile(r.times, 50))}, p95 ${secs(percentile(r.times, 95))}`,
    )
  }
  const date = new Date().toISOString().slice(0, 10)
  writeFileSync(`${ROOT}docs/latency.md`, renderMarkdown({ date, url: base, modelId, n, results }))
  console.log('wrote docs/latency.md')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
