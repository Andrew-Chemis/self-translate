import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  checkCostsDoc,
  checkDemoGif,
  checkEvalSentences,
  checkFreshReport,
  checkLlmsTxt,
  checkManifest,
  checkNumbers,
  checkNumbersLive,
  checkSecurityHeaders,
  checkWorkedPairs,
  commitRecord,
  loadFacts,
  runDate,
} from '../scripts/grade/checks-second.mjs'
import { normalize, readBlock, render } from '../scripts/project-costs.mjs'
import { withHeadersRoute } from '../scripts/add-headers-route.mjs'
import { percentile } from '../scripts/measure-latency.mjs'
import { summarize } from '../evals/translation/run.mjs'
import { CSP, SECURITY_HEADERS } from '../shared/securityHeaders.ts'
import { WORKED_PAIRS } from '../shared/phrases.ts'

const ROOT = new URL('../', import.meta.url)
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8')
const readme = read('README.md')
const about = read('public/about.html')
const llms = read('public/llms.txt')
const article = read('docs/article.md')
const facts = await loadFacts(ROOT.pathname)

describe('H3 llms.txt', () => {
  it('passes for the committed file', () => {
    expect(checkLlmsTxt(llms, { readme, about }).status).toBe('PASS')
  })
  it('fails when the file is missing, has no H1, or lists a service the README does not', () => {
    expect(checkLlmsTxt(null, { readme, about }).status).toBe('FAIL')
    expect(checkLlmsTxt(llms.replace(/^# .*/m, 'Self-translate'), { readme, about }).status).toBe(
      'FAIL',
    )
    expect(
      checkLlmsTxt(llms.replace('- Amazon Polly:', '- Amazon Lex:'), { readme, about }).status,
    ).toBe('FAIL')
  })
})

describe('H4 numbers agree', () => {
  const docs = { README: readme, article, about, llms }
  it('finds no disagreement in the committed documents', () => {
    expect(checkNumbers(docs, facts)).toEqual([])
  })
  it('catches a stale phrase count, a stale cost and an unpriced model', () => {
    expect(
      checkNumbers(
        { ...docs, README: readme.replace('32 sample phrases', '31 sample phrases') },
        facts,
      ),
    ).not.toEqual([])
    expect(
      checkNumbers({ ...docs, README: readme.replace('**$0.0066**', '**$0.0055**') }, facts),
    ).not.toEqual([])
    expect(checkNumbers({ ...docs, article: `${article}\nHaiku 9.9 is used.` }, facts)).not.toEqual(
      [],
    )
  })
  it('compares /api/health with the code and the README', () => {
    const health = {
      phrases: facts.phrases,
      estimate: {
        modelId: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
        perSentenceUsd: facts.models.find((m) => m.label.endsWith('4.5')).perSentence,
      },
      services: { bedrock: {}, polly: {}, transcribe: {} },
    }
    expect(checkNumbersLive(health, facts, readme)).toEqual([])
    expect(checkNumbersLive({ ...health, phrases: 31 }, facts, readme)).not.toEqual([])
  })
})

describe('H5 live matches repo', () => {
  it('passes on either sha, warns on a mismatch or a missing field', () => {
    expect(commitRecord({ commit: 'abc1234' }, 'abc1234', 'x').status).toBe('PASS')
    expect(commitRecord({ commit: 'abc1234' }, 'x', 'abc1234').status).toBe('PASS')
    expect(commitRecord({ commit: 'abc1234' }, 'def5678', 'def5678').status).toBe('WARN')
    expect(commitRecord({}, 'a', 'b').status).toBe('WARN')
  })
})

describe('H10, H11 and H16 owner artifacts', () => {
  it('warns until the GIF exists, then checks size and reference', () => {
    expect(checkDemoGif({ readme, size: null }).status).toBe('WARN')
    expect(checkDemoGif({ readme, size: 500_000 }).status).toBe('PASS')
    expect(checkDemoGif({ readme, size: 3_000_000 }).status).toBe('FAIL')
    expect(checkDemoGif({ readme: 'no image', size: 500_000 }).status).toBe('FAIL')
  })
  it('the README shows the GIF within its first lines', () => {
    expect(readme.split('\n').slice(0, 12).join('\n')).toContain('docs/media/demo.gif')
  })
  it('warns when a report is absent or older than 30 days', () => {
    const now = Date.parse('2026-12-18')
    const opts = { what: 'x', command: 'y' }
    expect(checkFreshReport('H11', null, now, opts).status).toBe('WARN')
    expect(checkFreshReport('H11', 'Run date: 2026-12-10\n', now, opts).status).toBe('PASS')
    expect(checkFreshReport('H11', 'Run date: 2026-10-01\n', now, opts).status).toBe('WARN')
    expect(checkFreshReport('H11', 'no date', now, opts).status).toBe('FAIL')
    expect(runDate('Run date: 2026-12-10')).toBe('2026-12-10')
  })
  it('holds 30 distinct sentences over 3 levels', () => {
    expect(checkEvalSentences(read('evals/translation/sentences.json')).status).toBe('PASS')
    expect(checkEvalSentences('[]').status).toBe('FAIL')
  })
})

describe('H13 security headers', () => {
  const headers = new Headers(SECURITY_HEADERS)
  it('passes for the headers the app ships', () => {
    expect(checkSecurityHeaders(headers, { where: 'page' }).problems).toEqual([])
  })
  it('names each missing header', () => {
    const bare = new Headers({ 'content-security-policy': CSP.replace("default-src 'self'; ", '') })
    expect(checkSecurityHeaders(bare, { where: 'page' }).problems.length).toBeGreaterThan(3)
    expect(checkSecurityHeaders(new Headers(), { where: 'page', meta: CSP }).metaCsp).toBe(true)
  })
  it('puts the same headers in a headers route first in the manifest, once', () => {
    const manifest = { routes: [{ source: '^/.*$', target: { kind: 'static' } }] }
    const once = withHeadersRoute(manifest)
    expect(once.routes[0].target.kind).toBe('headers')
    expect(once.routes[0].headers).toEqual(SECURITY_HEADERS)
    expect(withHeadersRoute(once)).toEqual(once)
  })
})

describe('H14 manifest', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  it('is complete', () => {
    expect(checkManifest(manifest)).toEqual([])
  })
  it('needs a maskable icon and standalone display', () => {
    expect(
      checkManifest({ ...manifest, icons: manifest.icons.filter((i) => i.purpose !== 'maskable') }),
    ).toContain('no maskable icon')
    expect(checkManifest({ ...manifest, display: 'browser' })).toHaveLength(1)
  })
})

describe('H18 static copy matches live', () => {
  const live = { ja: '水をください。', es: 'Agua, por favor.', it: "Un'acqua, per favore." }
  it('passes when each language matches', () => {
    expect(checkWorkedPairs(WORKED_PAIRS, live).status).toBe('PASS')
  })
  it('fails and names the language that differs', () => {
    const r = checkWorkedPairs(WORKED_PAIRS, { ...live, es: 'Agua, por favor' })
    expect(r.status).toBe('FAIL')
    expect(r.evidence).toMatch(/^es:/)
  })
})

describe('H17 costs doc', () => {
  const doc = read('docs/costs.md')
  it('matches the script output', () => {
    expect(checkCostsDoc(doc, render(), normalize, readBlock).status).toBe('PASS')
  })
  it('fails when a figure drifts or a limit has no status', () => {
    expect(
      checkCostsDoc(doc.replace('$0.0040', '$0.0099'), render(), normalize, readBlock).status,
    ).toBe('FAIL')
    expect(
      checkCostsDoc(doc.replaceAll('unverified', ''), render(), normalize, readBlock).status,
    ).toBe('FAIL')
  })
})

describe('latency and eval helpers', () => {
  it('takes nearest-rank percentiles', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    expect(percentile(v, 50)).toBe(5)
    expect(percentile(v, 95)).toBe(10)
    expect(percentile([], 50)).toBeNull()
  })
  it('summarises verdicts and failures per level', () => {
    const rows = [
      { id: 'a', level: 'beginner', verdict: 'correct' },
      { id: 'b', level: 'beginner', verdict: 'close' },
      { id: 'c', level: 'challenge', error: 'cap_ip: stop' },
      { id: 'd', level: 'challenge', verdict: 'off' },
    ]
    const s = summarize(rows)
    expect(s.overall).toMatchObject({ correct: 1, close: 1, off: 1, error: 1, total: 4 })
    expect(s.overall.agreement).toBeCloseTo(1 / 3)
    expect(s.levels.beginner.agreement).toBe(0.5)
    expect(s.failures.map((f) => f.id)).toEqual(['b', 'c', 'd'])
  })
})
