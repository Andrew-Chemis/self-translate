import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { RETRY_WAITS_MS, isCapCode, postJson, retryRateLimited } from '../scripts/lib/http.mjs'
import { commitsMatch, failureMessage, waitForCommit } from '../scripts/check-deployed-commit.mjs'
import { checkPreview, userCommand } from '../scripts/check-preview.mjs'
import { DEFAULT_LOGS_COMMAND, buildCommand, report, scanLogs } from '../scripts/scan-logs.mjs'
import { checkOrder, estimateChecks, outcomeOf, summarizeWarm } from '../scripts/warm-examples.mjs'
import {
  flagged,
  mergeRows,
  parseSampleQuality,
  renderSampleQuality,
} from '../scripts/lib/sample-quality.mjs'
import { checkSampleQuality, costsModelProblems } from '../scripts/grade/checks-second.mjs'
import { summarize } from '../evals/translation/run.mjs'

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const json = (status, body) => new Response(JSON.stringify(body), { status })
const apiError = (status, code) => json(status, { error: { code, message: 'x' } })

describe('429 handling (scripts/lib/http.mjs)', () => {
  const slept = []
  const sleep = async (ms) => void slept.push(ms)
  const fetchOf = (...answers) => {
    let i = 0
    return async () => answers[Math.min(i++, answers.length - 1)]()
  }

  it('waits with backoff and retries a per-minute 429, then returns the success', async () => {
    slept.length = 0
    const res = await postJson(
      'http://x',
      '/api/examples',
      {},
      {
        sleep,
        fetchImpl: fetchOf(
          () => apiError(429, 'rate_limited'),
          () => apiError(429, 'rate_limited'),
          () => json(200, { natural: 'n' }),
        ),
      },
    )
    expect(res).toMatchObject({ ok: true, status: 200, retries: 2, capped: false })
    expect(slept).toEqual(RETRY_WAITS_MS.slice(0, 2))
  })

  it('gives up after three retries and reports rateLimited', async () => {
    slept.length = 0
    const res = await postJson(
      'http://x',
      '/api/check',
      {},
      {
        sleep,
        fetchImpl: fetchOf(() => apiError(429, 'rate_limited')),
      },
    )
    expect(res).toMatchObject({
      ok: false,
      status: 429,
      retries: 3,
      rateLimited: true,
      capped: false,
    })
    expect(slept).toEqual(RETRY_WAITS_MS)
  })

  it('never retries a cap and marks it capped', async () => {
    slept.length = 0
    for (const code of ['cap_ip', 'cap_example', 'cap_total', 'cap_check']) {
      const res = await postJson(
        'http://x',
        '/api/check',
        {},
        {
          sleep,
          fetchImpl: fetchOf(() => apiError(429, code)),
        },
      )
      expect(res).toMatchObject({ capped: true, retries: 0, code })
    }
    expect(slept).toEqual([])
    expect(isCapCode('rate_limited')).toBe(false)
  })

  it('does not retry other failures', async () => {
    slept.length = 0
    const out = await retryRateLimited(async () => ({ status: 502, code: 'translate_failed' }), {
      sleep,
    })
    expect(out).toMatchObject({ status: 502, retries: 0 })
    expect(slept).toEqual([])
  })
})

describe('deployed-commit gate', () => {
  it('matches short SHAs by prefix', () => {
    expect(commitsMatch('abc1234', 'abc1234')).toBe(true)
    expect(commitsMatch('abc1234', 'abc12345')).toBe(true)
    expect(commitsMatch('abc1234', 'def5678')).toBe(false)
    expect(commitsMatch('dev', 'abc1234')).toBe(false)
    expect(commitsMatch(null, 'abc1234')).toBe(false)
  })

  const clock = () => {
    let t = 0
    return { now: () => t, sleep: async (ms) => void (t += ms) }
  }

  it('polls until the commit arrives', async () => {
    const c = clock()
    const answers = ['old1111', 'old1111', 'abc1234']
    const out = await waitForCommit({
      base: 'http://x',
      expected: 'abc1234',
      ...c,
      fetchImpl: async () => json(200, { commit: answers.shift() }),
    })
    expect(out).toMatchObject({ ok: true, attempts: 3, commit: 'abc1234' })
  })

  it('fails after the timeout with the stale commit named', async () => {
    const c = clock()
    const out = await waitForCommit({
      base: 'http://x',
      expected: 'abc1234',
      timeoutMs: 120_000,
      ...c,
      fetchImpl: async () => json(200, { commit: 'old1111' }),
    })
    expect(out).toMatchObject({ ok: false, commit: 'old1111' })
    expect(c.now()).toBeLessThanOrEqual(120_000)
    expect(failureMessage(out, 'abc1234', 120)).toMatch(/old1111.*abc1234/)
  })

  it('survives a failing health call and reports the error', async () => {
    const c = clock()
    const out = await waitForCommit({
      base: 'http://x',
      expected: 'abc1234',
      timeoutMs: 20_000,
      ...c,
      fetchImpl: async () => {
        throw new Error('connect refused')
      },
    })
    expect(out.ok).toBe(false)
    expect(failureMessage(out, 'abc1234', 20)).toMatch(/connect refused/)
  })
})

describe('audio gate', () => {
  const r = (targetLang, phraseId, o) => ({ targetLang, phraseId, ...o })
  it('turns an example answer into an outcome', () => {
    expect(outcomeOf({ ok: true, status: 200, body: { natural: 'n' } })).toMatchObject({
      ok: true,
      natural: 'n',
    })
    expect(outcomeOf({ ok: true, status: 200, body: { audio_failed: true } })).toMatchObject({
      ok: false,
      code: 'audio_failed',
    })
    expect(outcomeOf({ ok: false, capped: true, status: 429, code: 'cap_example' })).toMatchObject({
      capped: true,
    })
  })

  it('exits 0 only when every example warmed', () => {
    const all = [r('ja', 'a', { ok: true }), r('es', 'a', { ok: true })]
    expect(summarizeWarm(all, 2).code).toBe(0)
    expect(summarizeWarm(all, 3).code).toBe(1)
  })

  it('lists audio_failed ids and exits 1', () => {
    const s = summarizeWarm(
      [r('ja', 'a', { ok: true }), r('ja', 'b', { ok: false, code: 'audio_failed' })],
      2,
    )
    expect(s).toMatchObject({ code: 1, warmed: 1, audioFailed: ['ja:b'] })
  })

  it('treats a cap as capped (exit 3), and a failure beside it as exit 1', () => {
    const capped = r('es', 'c', { ok: false, capped: true, code: 'cap_example' })
    expect(summarizeWarm([r('ja', 'a', { ok: true }), capped], 2)).toMatchObject({
      code: 3,
      capped: ['es:c'],
    })
    expect(
      summarizeWarm([capped, r('ja', 'b', { ok: false, status: 502, code: 'x' })], 2).code,
    ).toBe(1)
  })
})

describe('server-log scan', () => {
  const fixture = [
    '2026-12-18T10:00:00Z [server] listening on 0.0.0.0:8080',
    '2026-12-18T10:00:01Z [translate] usage input_tokens=400 output_tokens=500',
    '2026-12-18T10:00:02Z [speak] {"name":"TimeoutError","status":503}',
    '2026-12-18T10:00:03Z [speak-marks] {"name":"Error"}',
    '2026-12-18T10:00:04Z [unhandled] {"name":"TypeError"}',
    '2026-12-18T10:00:05Z {"event":"cap_hit","kind":"example","scope":"total"}',
    '2026-12-18T10:00:06Z WARN something odd',
    '2026-12-18T10:00:07Z POST /api/phrases 502 120ms',
    '2026-12-18T10:00:08Z {"level":"warn","msg":"slow"}',
    '2026-12-18T10:00:09Z GET /api/health 200 3ms',
    '',
  ].join('\n')

  it('fails on speak, speak-marks, unhandled and 5xx lines and counts WARN', () => {
    const out = scanLogs(fixture)
    expect(out.lines).toBe(10)
    expect(out.failures.map((f) => f.rule)).toEqual(['speak', 'speak', 'unhandled', '5xx'])
    expect(out.warns).toBe(3)
    expect(report(out, 'T')).toMatch(/WARN count 3/)
  })

  it('passes a clean log', () => {
    const out = scanLogs(
      '[server] listening\n[translate] usage input_tokens=1 output_tokens=2\nGET /api/health 200\n',
    )
    expect(out).toMatchObject({ failures: [], warns: 0 })
  })

  it('does not take a 5xx-looking number elsewhere for a status', () => {
    expect(scanLogs('request took 500 ms, id 5001234, port 8500').failures).toEqual([])
    expect(scanLogs('{"status":500}').failures).toHaveLength(1)
    expect(scanLogs('HTTP/1.1 503 Service Unavailable').failures).toHaveLength(1)
  })

  it('fills the command template without a shell', () => {
    expect(
      buildCommand(DEFAULT_LOGS_COMMAND, {
        app: 'a',
        env: 'production',
        since: '2026-12-18T10:00:00Z',
      }),
    ).toEqual({
      cmd: 'aws',
      args: [
        'amplifygen3',
        'logs',
        'get',
        '--app',
        'a',
        '--env',
        'production',
        '--log-type',
        'runtime',
        '--start-time',
        '2026-12-18T10:00:00Z',
      ],
    })
  })
})

/** Every `aws <service> <command>` in a script with the flags on its logical line. */
function awsCommands(script) {
  const text = script
    .replace(/\\\n\s*/g, ' ')
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n')
  const found = new Map()
  for (const m of text.matchAll(/\baws\s+([a-z][a-z0-9-]*)((?:\s+[a-z][a-z0-9-]*)*)([^\n]*)/g)) {
    const [, service, words, rest] = m
    const subs = words.trim().split(/\s+/).filter(Boolean)
    const key = [service, ...subs.slice(0, service === 'amplifygen3' ? 2 : 1)].join(' ')
    const flags = found.get(key) ?? new Set()
    for (const f of rest.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*/g)) flags.add(f[0])
    found.set(key, flags)
  }
  return found
}

describe('first-deploy.sh --dry-run table', () => {
  const script = read('scripts/first-deploy.sh')
  const table = new Map(
    [...script.matchAll(/^\s+"([^"|]+)\|([^"]*)"$/gm)].map((m) => [m[1], new Set(m[2].split(' '))]),
  )

  it('lists every aws command the script uses, with its flags', () => {
    const used = awsCommands(script)
    expect(used.size).toBeGreaterThan(8)
    for (const [cmd, flags] of used) {
      expect(table.has(cmd), `${cmd} is not in CLI_TABLE`).toBe(true)
      for (const f of flags)
        expect(table.get(cmd).has(f), `${cmd} ${f} is not in CLI_TABLE`).toBe(true)
    }
  })

  it('lists the commands of the quota script and of the log scan', () => {
    for (const [cmd, flags] of awsCommands(read('scripts/check-bedrock-quota.sh'))) {
      expect(table.has(cmd), `${cmd} is not in CLI_TABLE`).toBe(true)
      for (const f of flags) expect(table.get(cmd).has(f), `${cmd} ${f}`).toBe(true)
    }
    const logs = awsCommands(DEFAULT_LOGS_COMMAND).get('amplifygen3 logs get')
    expect(logs.size).toBeGreaterThan(0)
    for (const f of logs) expect(table.get('amplifygen3 logs get').has(f), f).toBe(true)
  })

  it('has no table row the script does not use, except the quota and log rows', () => {
    const used = awsCommands(script)
    const others = new Set([
      'service-quotas list-service-quotas',
      'service-quotas get-service-quota',
      'amplifygen3 logs get',
    ])
    for (const cmd of table.keys()) expect(used.has(cmd) || others.has(cmd), cmd).toBe(true)
  })

  it('wires every gate into the script', () => {
    expect(script).toMatch(/check-deployed-commit\.mjs/)
    expect(script).toMatch(/warm-examples\.mjs/)
    expect(script).toMatch(/scan-logs\.mjs/)
    expect(script).toMatch(/--dry-run\) DRY_RUN=1/)
  })
})

describe('sample quality (--check-samples, H19)', () => {
  const row = (lang, id, verdict, date = '2026-12-18') => ({
    lang,
    id,
    english: 'Nice to meet you.',
    natural: lang === 'ja' ? 'お会いしましたね。' : 'Mucho gusto.',
    verdict,
    back: 'We have met before | really',
    date,
  })

  it('round-trips through the markdown file', () => {
    const rows = [row('ja', 'a', 'off'), row('es', 'a', 'correct')]
    const text = renderSampleQuality({
      date: '2026-12-18',
      url: 'https://x',
      modelId: 'm',
      rows,
      total: 64,
    })
    const parsed = parseSampleQuality(text)
    expect(parsed.runDate).toBe('2026-12-18')
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0]).toMatchObject({
      lang: 'ja',
      id: 'a',
      verdict: 'off',
      natural: 'お会いしましたね。',
    })
    expect(text).toMatch(/2 of 64 examples checked/)
    expect(text).toMatch(/- ja a: off/)
  })

  it('keeps the newest check per example and checks the unchecked first', () => {
    const merged = mergeRows([row('ja', 'a', 'off', '2026-12-01')], [row('ja', 'a', 'correct')])
    expect(merged).toHaveLength(1)
    expect(flagged(merged)).toEqual([])
    const examples = [
      { targetLang: 'ja', phraseId: 'a' },
      { targetLang: 'ja', phraseId: 'b' },
    ]
    expect(checkOrder(examples, [row('ja', 'a', 'correct')]).map((e) => e.phraseId)).toEqual([
      'b',
      'a',
    ])
  })

  it('estimates in dollars and the H19 record warns on missing, stale and off', async () => {
    expect(await estimateChecks('anthropic.claude-haiku-5-5', 30)).toBeGreaterThan(0)
    const now = Date.parse('2026-12-20')
    const good = renderSampleQuality({
      date: '2026-12-18',
      url: 'u',
      modelId: 'm',
      rows: [row('ja', 'a', 'correct')],
      total: 64,
    })
    expect(checkSampleQuality(null, now).status).toBe('WARN')
    expect(checkSampleQuality(good, now).status).toBe('PASS')
    expect(checkSampleQuality(good, Date.parse('2027-02-20')).status).toBe('WARN')
    const bad = renderSampleQuality({
      date: '2026-12-18',
      url: 'u',
      modelId: 'm',
      rows: [row('ja', 'a', 'off')],
      total: 64,
    })
    const rec = checkSampleQuality(bad, now)
    expect(rec.status).toBe('WARN')
    expect(rec.evidence).toMatch(/ja a/)
  })
})

describe('H4 live: /api/costs names the model /api/health reports', () => {
  const health = { services: { bedrock: { modelId: 'anthropic.claude-haiku-5-5' } } }
  const costs = (modelId, label = 'Claude Haiku 5.5') => ({
    estimate: { modelId, lines: [{ label }] },
  })
  it('passes when they agree', () => {
    expect(costsModelProblems(health, costs('anthropic.claude-haiku-5-5'))).toEqual([])
  })
  it('flags a different model, no model and an unpriced one', () => {
    expect(costsModelProblems(health, costs('us.anthropic.claude-haiku-4-5'))).toHaveLength(1)
    expect(costsModelProblems(health, null)).toHaveLength(1)
    expect(
      costsModelProblems(health, costs('anthropic.claude-haiku-5-5', 'x (no price listed)')),
    ).toHaveLength(1)
  })
})

describe('the eval counts a cap as capped, not as an error', () => {
  it('keeps capped rows out of the agreement rate', () => {
    const s = summarize([
      { id: 'a', level: 'beginner', verdict: 'correct' },
      { id: 'b', level: 'beginner', capped: true, error: 'cap_ip: x' },
    ])
    expect(s.overall).toMatchObject({ correct: 1, capped: 1, error: 0, agreement: 1 })
  })
})

describe('scanLogs on real runtime lines (staging, 2026-12-17 and 18)', () => {
  const lines = [
    '[nodejs] Starting server on 0.0.0.0:3000 (startupTimeout=30000ms, gracePeriod=500ms)',
    '{"timestamp":"2026-12-18T05:42:41.983Z","level":"INFO","message":"[server] listening on 0.0.0.0:3000","region":"us-west-2"}',
    '{"timestamp":"2026-12-17T20:24:07.339Z","level":"ERROR","message":"[speak] {\\"name\\":\\"Error\\",\\"code\\":\\"ERR_HTTP2_SESSION_ERROR\\"}","requestId":"R1","region":"us-west-2"}',
    '{"timestamp":"2026-12-17T20:24:07.340Z","level":"ERROR","message":"[speak-marks] {\\"name\\":\\"AbortError\\"}","requestId":"R1","region":"us-west-2"}',
    '{"timestamp":"2026-12-17T20:30:00.000Z","level":"WARN","message":"{\\"event\\":\\"cap_hit\\",\\"kind\\":\\"check\\",\\"scope\\":\\"ip\\"}","region":"us-west-2"}',
  ]

  it('fails on the two Polly lines, counts the cap warning, and passes the startup lines', () => {
    const r = scanLogs(lines.join('\n'))
    expect(r.failures).toHaveLength(2)
    expect(r.warns).toBe(1)
    expect(scanLogs(lines.slice(0, 2).join('\n')).failures).toHaveLength(0)
  })
})

describe('the preview gate', () => {
  const workflow = read('.github/workflows/deploy.yml')

  it('deploys to preview and checks it before production', () => {
    const order = [
      'deploy --env preview --prebuilt',
      'scripts/check-preview.mjs',
      'deploy --env production --prebuilt',
    ].map((s) => workflow.indexOf(s))
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })

  it('has no way to write to production', () => {
    for (const verb of ['create', 'delete']) {
      expect(userCommand(false, verb, 'a').join(' ')).toContain('--env preview')
    }
    expect(read('scripts/check-preview.mjs')).not.toMatch(/['"]production['"]/)
  })

  it('stops at the first failure, before it signs in', async () => {
    const results = await checkPreview({
      base: 'http://x',
      email: 'e',
      password: 'p',
      fetchImpl: async (url) =>
        url.endsWith('/api/config')
          ? json(200, { url: 'http://b', publishableKey: 'k' })
          : json(200, { backend: 'ok' }),
    })
    expect(results.at(-1)).toMatchObject({ name: 'a visitor cannot read sentences', ok: false })
  })
})
