#!/usr/bin/env node
// Translation quality eval against a deployed app. For each of the 30 fixed sentences it asks
// /api/phrases for a translation, then asks /api/check whether that translation, read back as a
// learner's answer, still means the English sentence. The verdict is the model's own back-translation
// judgement, so this measures round-trip agreement, not fluency.
//   node evals/translation/run.mjs --url https://<app URL> [--lang ja|es] [--max-usd 0.25] [--limit N]
// Writes evals/translation/results.json and results.md. Spends real AWS money: see the estimate it
// prints first. Paced under the per-IP limit of 20 requests a minute.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

const DIR = fileURLToPath(new URL('.', import.meta.url))
export const PACE_MS = 3300

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** One retry after a minute-bucket refill when the per-IP limit answers 429. */
async function post(base, path, body) {
  try {
    return await postOnce(base, path, body)
  } catch (err) {
    if (err.code !== 'rate_limited') throw err
    await sleep(15_000)
    return postOnce(base, path, body)
  }
}

async function postOnce(base, path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(70_000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok)
    throw Object.assign(new Error(json.error?.message ?? `HTTP ${res.status}`), {
      code: json.error?.code ?? `http_${res.status}`,
    })
  return json
}

const tally = (list) => {
  const t = { correct: 0, close: 0, off: 0, error: 0 }
  for (const r of list) t[r.error ? 'error' : r.verdict]++
  const scored = list.length - t.error
  return { ...t, total: list.length, agreement: scored ? t.correct / scored : null }
}

/** Verdict counts, the agreement rate and the failures, overall and per level. */
export function summarize(rows) {
  const levels = {}
  for (const level of new Set(rows.map((r) => r.level)))
    levels[level] = tally(rows.filter((r) => r.level === level))
  return {
    overall: tally(rows),
    levels,
    failures: rows.filter((r) => r.error || r.verdict !== 'correct'),
  }
}

const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(0)}%`)
const cell = (s) =>
  String(s ?? '')
    .replace(/\|/g, '/')
    .replace(/\s+/g, ' ')

const tableRow = (name, t) =>
  `| ${name} | ${t.total} | ${t.correct} | ${t.close} | ${t.off} | ${t.error} | ${pct(t.agreement)} |`

export function renderMarkdown({ date, url, lang, modelId, summary, spentUsd }) {
  return [
    '# Translation quality eval',
    '',
    `Run date: ${date}`,
    '',
    `App: ${url}. Target language: ${lang}. Model: ${modelId ?? 'unknown'}. Estimated spend: about $${spentUsd.toFixed(3)} (an estimate from server/costs.ts, not a bill).`,
    '',
    'Each fixed English sentence is translated by the app, then the translation is submitted to the Say it meaning check as if a learner had said it. The verdict is the model back-translating its own output, so a high agreement rate shows round-trip consistency and does not prove the Japanese or Spanish is natural. A human reviewer has not read these results.',
    '',
    '| Level | Sentences | Correct | Close | Off | Errors | Agreement |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...Object.entries(summary.levels).map(([k, t]) => tableRow(k, t)),
    tableRow('**All**', summary.overall),
    '',
    '## Failures',
    '',
    summary.failures.length === 0
      ? 'None.'
      : [
          '| Id | English | Translation | Back-translation | Verdict | Note |',
          '| --- | --- | --- | --- | --- | --- |',
          ...summary.failures.map(
            (f) =>
              `| ${f.id} | ${cell(f.english)} | ${cell(f.natural)} | ${cell(f.back_translation)} | ${f.error ? `error: ${cell(f.error)}` : f.verdict} | ${cell(f.note)} |`,
          ),
        ].join('\n'),
    '',
  ].join('\n')
}

/** Estimated USD for n translations and n checks on this model, without the recording both include in server/costs.ts. */
export async function estimateSpend(modelId, n) {
  const costs = await import('../../server/costs.ts')
  const sentence = costs.estimateCostPerSentence(modelId)
  const recording =
    costs.TYPICAL_SENTENCE.recordingSeconds * costs.TRANSCRIBE_STREAMING_USD_PER_SECOND
  const translate = sentence.perSentenceUsd - recording
  const check =
    (costs.estimateCostPerCheck(modelId) ?? 0) -
    costs.TYPICAL_CHECK.recordingSeconds * costs.TRANSCRIBE_STREAMING_USD_PER_SECOND
  return n * (translate + check)
}

async function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      lang: { type: 'string', default: 'ja' },
      'max-usd': { type: 'string', default: '0.25' },
      limit: { type: 'string' },
    },
  })
  if (!values.url || !['ja', 'es'].includes(values.lang)) {
    console.error(
      'usage: node evals/translation/run.mjs --url https://<app URL> [--lang ja|es] [--max-usd 0.25] [--limit N]',
    )
    process.exit(2)
  }
  const base = values.url.replace(/\/$/, '')
  const all = JSON.parse(readFileSync(`${DIR}sentences.json`, 'utf8'))
  const sentences = values.limit ? all.slice(0, Number(values.limit)) : all
  const health = await (await fetch(`${base}/api/health`)).json()
  const modelId = health.services?.bedrock?.modelId
  const estimate = await estimateSpend(modelId, sentences.length)
  console.log(
    `${sentences.length} translations and ${sentences.length} checks on ${modelId}: estimated $${estimate.toFixed(3)} (limit ${values['max-usd']}), about ${Math.round((sentences.length * 2 * PACE_MS) / 60000)} minutes.`,
  )
  if (estimate > Number(values['max-usd'])) {
    console.error('The estimate is over --max-usd. Raise it to run anyway.')
    process.exit(1)
  }
  const rows = []
  for (const s of sentences) {
    const row = { ...s }
    try {
      const phrase = await post(base, '/api/phrases', {
        english: s.english,
        targetLang: values.lang,
      })
      row.natural = phrase.natural
      await sleep(PACE_MS)
      const check = await post(base, '/api/check', {
        english: s.english,
        transcript: phrase.natural,
        lang: values.lang,
      })
      Object.assign(row, {
        verdict: check.verdict,
        back_translation: check.back_translation,
        note: check.note,
      })
    } catch (err) {
      row.error = `${err.code ?? 'error'}: ${err.message}`
      if (err.code === 'cap_ip' || err.code === 'cap_check' || /cap/.test(err.code ?? '')) {
        rows.push(row)
        console.error(`stopped at ${s.id}: ${row.error}`)
        break
      }
    }
    rows.push(row)
    console.log(`${s.id} ${row.verdict ?? row.error}`)
    await sleep(PACE_MS)
  }
  const summary = summarize(rows)
  const date = new Date().toISOString().slice(0, 10)
  writeFileSync(
    `${DIR}results.json`,
    JSON.stringify({ date, url: base, lang: values.lang, modelId, summary, rows }, null, 2) + '\n',
  )
  writeFileSync(
    `${DIR}results.md`,
    renderMarkdown({ date, url: base, lang: values.lang, modelId, summary, spentUsd: estimate }),
  )
  console.log(`agreement ${pct(summary.overall.agreement)}; wrote results.json and results.md`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
