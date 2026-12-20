// Group H "Second look": the checks added after the first scan. Repo-side checks are pure functions
// over text; the ones that need a browser or a live URL are in checks-second-page.mjs.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { honestyFindings, honestyTargets } from '../lib/honesty.mjs'
import { git } from '../lib/repo.mjs'
import { sampleDataProblems } from '../lib/sample-data.mjs'
import { SAMPLE_QUALITY_FILE, parseSampleQuality } from '../lib/sample-quality.mjs'
import { SERVICE_NAMES, aboutServices, claimedServices, keyOf, rec } from './checks-repo.mjs'

const DAY_MS = 86_400_000
const STALE_DAYS = 30

const verdict = (id, ok, value, threshold, evidence = '') =>
  rec(id, ok ? 'PASS' : 'FAIL', value, threshold, evidence)
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x))
const read = (root, f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : null)

/** H3: llms.txt per llmstxt.org, with the README's service set and the About page's facts. */
export function checkLlmsTxt(txt, { readme, about }) {
  if (txt === null)
    return rec('H3', 'FAIL', 'missing', 'public/llms.txt exists', 'add public/llms.txt')
  const problems = []
  const lines = txt.split('\n')
  if (!/^# \S/.test(lines.find((l) => l.trim()) ?? '')) problems.push('first line is not an H1')
  if (!lines.some((l) => /^> \S/.test(l))) problems.push('no blockquote summary')
  const sections = txt.split(/^## /m).slice(1)
  if (sections.length === 0) problems.push('no H2 sections')
  const links = [...txt.matchAll(/^- \[[^\]]+\]\((https?:\/\/[^)\s]+)\)/gm)]
  if (links.length === 0) problems.push('no "- [name](url)" link list')
  if (/<[a-z][^>]*>/i.test(txt)) problems.push('contains HTML')
  const block = sections.find((s) => /^AWS services/i.test(s))
  const listed = new Set(
    (block ?? '')
      .split('\n')
      .filter((l) => l.startsWith('- '))
      .map((l) => keyOf(l.slice(2).split(':')[0].trim())),
  )
  const claimed = claimedServices(readme)
  if (!block) problems.push('no "AWS services" section')
  else if (!same(listed, claimed))
    problems.push(
      `services ${[...listed].toSorted().join(', ')} differ from the README table ${[...claimed].toSorted().join(', ')}`,
    )
  if (!same(listed, aboutServices(about))) problems.push('services differ from public/about.html')
  const app = readme.match(/https:\/\/self-translate\.amplify\.app/)?.[0]
  if (app && !txt.includes(app)) problems.push('does not link the live app')
  return verdict(
    'H3',
    problems.length === 0,
    `${links.length} links, ${listed.size} services`,
    'llmstxt.org format; its service list matches the README table and About',
    problems.join('; '),
  )
}

const docLabel = (v) => `Haiku ${v}`

/** The numbers the docs must agree on, read from the code. Needs Node's type stripping for .ts. */
export async function loadFacts(root) {
  const load = (f) => import(pathToFileURL(join(root, f)).href)
  const [phrases, languages, costs, config, project] = await Promise.all([
    load('shared/phrases.ts'),
    load('shared/languages.ts'),
    load('server/costs.ts'),
    load('server/config.ts'),
    load('scripts/project-costs.mjs'),
  ])
  const levels = {}
  for (const p of phrases.SAMPLE_PHRASES) levels[p.level] = (levels[p.level] ?? 0) + 1
  const { models } = project.compute()
  return {
    phrases: phrases.SAMPLE_PHRASES.length,
    levels,
    examples: phrases.SAMPLE_PHRASES.length * Object.keys(languages.LANGUAGES).length,
    models,
    modelVersion: (id) => /haiku[-._]?(\d)[-._](\d)/i.exec(id)?.slice(1, 3).join('.') ?? null,
    defaultModelId: config.DEFAULT_MODEL_ID,
    estimateFor: (id) => costs.estimateCostPerSentence(id),
  }
}

const usd4 = (n) => `$${n.toFixed(4)}`
const usd2 = (n) => `$${n.toFixed(2)}`

/** Counts, model names and service names in one document. */
function wordingProblems(name, text, facts) {
  const problems = []
  const versions = new Set(facts.models.map((m) => m.label.replace(/^Claude Haiku /, '')))
  const level = (n) => facts.levels[n] ?? 0
  for (const m of text.matchAll(/(\d+) sample phrases/g))
    if (+m[1] !== facts.phrases)
      problems.push(`${name}: ${m[1]} sample phrases, code has ${facts.phrases}`)
  const want = [level('beginner'), level('everyday'), level('challenge')]
  for (const m of text.matchAll(/(\d+) Beginner, (\d+) Everyday,? (?:and )?(\d+) Challenge/g))
    if (want.some((n, i) => +m[i + 1] !== n))
      problems.push(`${name}: levels ${m[1]}/${m[2]}/${m[3]}, code has ${want.join('/')}`)
  for (const m of text.matchAll(/Warming the (\d+) examples/g))
    if (+m[1] !== facts.examples)
      problems.push(`${name}: ${m[1]} examples, code has ${facts.examples}`)
  for (const m of text.matchAll(/Haiku (\d\.\d)/g))
    if (!versions.has(m[1]))
      problems.push(`${name}: names Haiku ${m[1]}, costs.ts prices ${[...versions].join(' and ')}`)
  const missing = SERVICE_NAMES.filter((s) => !new RegExp(s, 'i').test(text))
  if (missing.length) problems.push(`${name}: does not name ${missing.join(', ')}`)
  return problems
}

/** Cost figures in the README and article: the bold totals, check costs, full-cap days and months. */
function costProblems(docs, facts) {
  const problems = []
  const totals = new Set(facts.models.map((m) => usd4(m.perSentence)))
  const checks = facts.models.map((m) => usd4(m.perCheck))
  for (const name of ['README', 'article']) {
    const text = docs[name]
    if (text == null) continue
    for (const t of totals)
      if (!text.includes(`**${t}**`))
        problems.push(`${name}: bold per-sentence total ${t} not found`)
    for (const m of text.matchAll(/\*\*(\$\d+\.\d{4})\*\*/g))
      if (!totals.has(m[1])) problems.push(`${name}: per-sentence total ${m[1]} is not in costs.ts`)
    for (const c of checks)
      if (!text.includes(c)) problems.push(`${name}: Say it check cost ${c} not found`)
  }
  for (const m of facts.models) {
    const ceiling = m.scenarios.find((s) => s.name === 'Ceiling')
    if (docs.README != null && !docs.README.includes(usd2(ceiling.daily)))
      problems.push(`README: full-cap day ${usd2(ceiling.daily)} not found`)
    for (const s of m.scenarios)
      if (docs.article != null && !docs.article.includes(usd2(s.monthly)))
        problems.push(`article: ${s.name} month ${usd2(s.monthly)} (${m.label}) not found`)
  }
  for (const name of ['about', 'llms'])
    for (const m of (docs[name] ?? '').matchAll(/\$\d+\.\d{3,4}/g))
      if (![...totals, ...checks].includes(m[0]))
        problems.push(`${name}: ${m[0]} is not a costs.ts figure`)
  return problems
}

/** H4 text half: counts, per-sentence cost, model and service names across the documents. */
export function checkNumbers(docs, facts) {
  const problems = []
  for (const [name, text] of Object.entries(docs))
    if (text !== null) problems.push(...wordingProblems(name, text, facts))
  problems.push(...costProblems(docs, facts))
  const label = docLabel(facts.modelVersion(facts.defaultModelId) ?? '?')
  if (docs.README != null && !docs.README.includes(label))
    problems.push(`README: does not name the default model (${facts.defaultModelId})`)
  return problems
}

/** H4 live: the model /api/costs prices is the model /api/health reports. */
export function costsModelProblems(health, costs) {
  const reported = health.services?.bedrock?.modelId ?? health.estimate?.modelId
  const priced = costs?.estimate?.modelId
  if (!priced) return ['live /api/costs names no model']
  const problems = []
  if (priced !== reported)
    problems.push(`live /api/costs prices ${priced}, /api/health reports ${reported ?? 'no model'}`)
  if ((costs.estimate.lines ?? []).some((l) => l.label.endsWith('(no price listed)')))
    problems.push(`live /api/costs lists no price for ${priced}`)
  return problems
}

/** H4 live half: /api/health against the code and the README, and /api/costs against /api/health. */
export function checkNumbersLive(health, facts, readme, costs) {
  const problems = costs === undefined ? [] : costsModelProblems(health, costs)
  if (health.phrases !== facts.phrases)
    problems.push(
      `live reports ${health.phrases ?? 'no'} sample phrases, code has ${facts.phrases}`,
    )
  const modelId = health.estimate?.modelId ?? health.services?.bedrock?.modelId
  const version = modelId ? facts.modelVersion(modelId) : null
  if (!version) problems.push(`live model ${modelId ?? 'missing'} is not a priced Haiku model`)
  else {
    if (!readme.includes(docLabel(version)))
      problems.push(`README does not name the live model ${docLabel(version)}`)
    const row = facts.models.find((m) => m.label.endsWith(version))
    const live = health.estimate?.perSentenceUsd
    if (typeof live !== 'number') problems.push('live health has no per-sentence estimate')
    else if (row && usd4(live) !== usd4(row.perSentence))
      problems.push(`live per-sentence ${usd4(live)}, code ${usd4(row.perSentence)}`)
  }
  for (const key of ['bedrock', 'polly', 'transcribe'])
    if (!health.services?.[key]) problems.push(`live health lacks services.${key}`)
  return problems
}

export function numbersRecord(problems, live) {
  return verdict(
    'H4',
    problems.length === 0,
    problems.length
      ? `${problems.length} disagree`
      : 'phrase counts, costs, model and services agree',
    'README, article, About, llms.txt, costs.ts, phrases.ts and /api/health agree',
    [live ? '' : 'live health is compared on a --live run', ...problems.slice(0, 4)]
      .filter(Boolean)
      .join('; '),
  )
}

/** H5 local half: the build and the server are wired to report the commit. */
function commitWiring(root) {
  const app = read(root, 'server/app.ts') ?? ''
  const build = read(root, 'scripts/build-server.mjs') ?? ''
  const ok = /BUILD_COMMIT/.test(app) && /define:\s*\{\s*BUILD_COMMIT/.test(build)
  return verdict(
    'H5',
    ok,
    ok ? 'build bakes the short SHA into /api/health' : 'not wired',
    'scripts/build-server.mjs defines BUILD_COMMIT and server/app.ts reports it',
    'live compare runs with --live',
  )
}

/** H5 live half: WARN, not FAIL, when the deployed commit is not the repo's. */
export function commitRecord(health, local, origin) {
  const live = health.commit
  if (!live)
    return rec(
      'H5',
      'WARN',
      'no commit in /api/health',
      'live commit equals the repo commit',
      'the deployed build predates the commit field',
    )
  const ok = live === local || live === origin
  return rec(
    'H5',
    ok ? 'PASS' : 'WARN',
    `live ${live}, local ${local ?? 'unknown'}, origin/main ${origin ?? 'unknown'}`,
    'live commit equals git rev-parse --short HEAD or origin/main',
    ok ? '' : 'redeploy, or the checkout is ahead of the deploy',
  )
}

const shaOf = (ref) => {
  try {
    return git(['rev-parse', '--short=7', ref]).trim()
  } catch {
    return null
  }
}

export function gitShas() {
  return { local: shaOf('HEAD'), origin: shaOf('origin/main') }
}

/** H10: the README demo GIF exists, is under 2 MB and is referenced. */
export function checkDemoGif({ readme, size }) {
  const referenced = /!\[[^\]]*\]\(docs\/media\/demo\.gif\)/.test(readme)
  const top = readme.split('\n').slice(0, 12).join('\n').includes('docs/media/demo.gif')
  if (size === null)
    return rec(
      'H10',
      'WARN',
      referenced ? 'referenced, file not generated' : 'not referenced, no file',
      'docs/media/demo.gif exists, under 2 MB, referenced at the top of the README',
      'awaits the owner: run node scripts/make-demo-gif.mjs after the redesign',
    )
  const problems = []
  if (size >= 2 * 1024 * 1024) problems.push(`${(size / 1048576).toFixed(1)} MB`)
  if (!referenced) problems.push('not referenced in the README')
  else if (!top) problems.push('not near the top of the README')
  return verdict(
    'H10',
    problems.length === 0,
    `${(size / 1024).toFixed(0)} KB`,
    'exists, under 2 MB, referenced at the top of the README',
    problems.join('; '),
  )
}

/** The Run date line of a generated report, or null. */
export const runDate = (text) => /^Run date:\s*(\d{4}-\d{2}-\d{2})/m.exec(text ?? '')?.[1] ?? null

/** H11 and H16: a report the owner produces with a live run, dated within 30 days. */
export function checkFreshReport(id, text, now, { what, command }) {
  if (text === null)
    return rec(
      id,
      'WARN',
      'not run yet',
      `${what} exists and is dated within ${STALE_DAYS} days`,
      `awaits the owner: ${command}`,
    )
  const date = runDate(text)
  if (!date) return rec(id, 'FAIL', 'no "Run date:" line', `${what} carries a Run date`, '')
  const age = Math.floor((now - Date.parse(date)) / DAY_MS)
  return rec(
    id,
    age > STALE_DAYS ? 'WARN' : 'PASS',
    `run ${date}, ${age} days old`,
    `dated within ${STALE_DAYS} days`,
    age > STALE_DAYS ? `rerun: ${command}` : '',
  )
}

/** H19: docs/sample-quality.md exists, is dated within 30 days and lists no `off` verdict. */
export function checkSampleQuality(text, now) {
  const command = 'node scripts/warm-examples.mjs <app URL> --check-samples --max-usd <n>'
  const threshold = `${SAMPLE_QUALITY_FILE} exists, is dated within ${STALE_DAYS} days and has no off verdict`
  if (text === null)
    return rec('H19', 'WARN', 'not run yet', threshold, `awaits the owner: ${command}`)
  const { runDate: date, rows } = parseSampleQuality(text)
  if (!date) return rec('H19', 'FAIL', 'no "Run date:" line', threshold, '')
  const age = Math.floor((now - Date.parse(date)) / DAY_MS)
  const off = rows.filter((r) => r.verdict === 'off')
  const close = rows.filter((r) => r.verdict === 'close')
  const problems = []
  if (age > STALE_DAYS) problems.push(`${age} days old; rerun: ${command}`)
  if (off.length) problems.push(`off: ${off.map((r) => `${r.lang} ${r.id}`).join(', ')}`)
  return rec(
    'H19',
    problems.length ? 'WARN' : 'PASS',
    `run ${date}, ${rows.length} checked, ${off.length} off, ${close.length} close`,
    threshold,
    problems.join('; '),
  )
}

/** H11 file shape: 30 fixed sentences over 3 levels. */
export function checkEvalSentences(json) {
  let list
  try {
    list = JSON.parse(json ?? '')
  } catch {
    return verdict(
      'H11a',
      false,
      'unreadable',
      'evals/translation/sentences.json is valid JSON',
      '',
    )
  }
  const levels = {}
  for (const s of list) levels[s.level] = (levels[s.level] ?? 0) + 1
  const ok =
    list.length === 30 &&
    Object.keys(levels).length === 3 &&
    new Set(list.map((s) => s.english)).size === 30
  return verdict(
    'H11a',
    ok,
    `${list.length} sentences, ${JSON.stringify(levels)}`,
    '30 distinct sentences across 3 levels',
    '',
  )
}

/** H14 static half: the manifest. */
export function checkManifest(manifest) {
  const problems = []
  for (const k of ['name', 'short_name', 'start_url']) if (!manifest[k]) problems.push(`no ${k}`)
  if (manifest.display !== 'standalone') problems.push(`display is ${manifest.display}`)
  const icons = manifest.icons ?? []
  const has = (size, purpose) =>
    icons.some(
      (i) =>
        i.sizes?.split(' ').includes(size) && (i.purpose ?? 'any').split(' ').includes(purpose),
    )
  if (!has('192x192', 'any')) problems.push('no 192 icon')
  if (!has('512x512', 'any')) problems.push('no 512 icon')
  if (!icons.some((i) => (i.purpose ?? '').includes('maskable'))) problems.push('no maskable icon')
  return problems
}

/** H13: the five headers, from a fetch of the page or the API. `meta` is the CSP from a meta tag, if any. */
export function checkSecurityHeaders(headers, { where, meta = '' }) {
  const get = (n) => headers.get?.(n) ?? headers[n.toLowerCase()] ?? ''
  const csp = get('content-security-policy')
  const problems = []
  const policy = csp || meta
  if (!policy) problems.push('no Content-Security-Policy')
  else {
    if (!/default-src/.test(policy)) problems.push('CSP has no default-src')
    if (/unsafe-eval/.test(policy)) problems.push('CSP allows unsafe-eval')
    if (where === 'page') {
      if (!/connect-src[^;]*wss:/.test(policy))
        problems.push('CSP does not allow the Transcribe wss host')
      if (!/media-src[^;]*data:[^;]*blob:|media-src[^;]*blob:[^;]*data:/.test(policy))
        problems.push('CSP media-src lacks data: and blob:')
    }
  }
  if (!/max-age=\d{7,}/.test(get('strict-transport-security')))
    problems.push('no Strict-Transport-Security of 3 months or more')
  if (get('x-content-type-options').toLowerCase() !== 'nosniff')
    problems.push('no X-Content-Type-Options: nosniff')
  if (!get('referrer-policy')) problems.push('no Referrer-Policy')
  if (!/microphone=\(self\)/.test(get('permissions-policy')))
    problems.push('Permissions-Policy lacks microphone=(self)')
  return { problems, headerCsp: Boolean(csp), metaCsp: Boolean(meta) }
}

/** H18: the Try it worked pair in the static copy is the sentence the live examples cache holds. */
export function checkWorkedPairs(pairs, liveNatural) {
  const problems = []
  const langs = Object.keys(pairs)
  for (const lang of langs) {
    const copy = pairs[lang].target.map(([text]) => text).join('')
    if (copy !== liveNatural[lang])
      problems.push(`${lang}: copy "${copy}", live "${liveNatural[lang]}"`)
  }
  return rec(
    'H18',
    problems.length === 0 ? 'PASS' : 'FAIL',
    problems.length === 0 ? `${langs.join(' and ')} match` : `${problems.length} differ`,
    'WORKED_PAIRS text equals the live /api/examples natural text for its id, in each language',
    problems.join('; '),
  )
}

/** H17: the generated block in docs/costs.md equals what the script prints; limits carry a status. */
export function checkCostsDoc(doc, generated, normalize, readBlock) {
  if (doc === null) return rec('H17', 'FAIL', 'missing', 'docs/costs.md exists', '')
  const block = readBlock(doc)
  const problems = []
  if (block === null) problems.push('no generated block')
  else if (normalize(block) !== normalize(generated))
    problems.push('the block differs from `node scripts/project-costs.mjs`; run it with --write')
  const limits = doc.split(/^## Free-plan limits/m)[1] ?? ''
  const rows = limits.split('\n').filter((l) => l.startsWith('|') && !/^\|\s*(Service|-)/.test(l))
  if (rows.length === 0) problems.push('no free-plan limits table')
  for (const r of rows)
    if (!/\b(unverified|verified)\b/i.test(r))
      problems.push(`limit row without a status: ${r.slice(0, 40)}`)
  return verdict(
    'H17',
    problems.length === 0,
    `${rows.length} limits listed`,
    'numbers match scripts/project-costs.mjs; each limit marked verified or unverified',
    problems.join('; '),
  )
}

/** H20: no copy claims to grade pronunciation; the app shows the words a speech engine heard. */
export function checkHonesty(root) {
  const found = honestyFindings(root)
  return verdict(
    'H20',
    found.length === 0,
    `${honestyTargets(root).length} files scanned, ${found.length} claims`,
    'no "pronunciation score", accent score, weakest sound, "still fails" or percent of words heard in UI copy, README, press release, llms.txt',
    found
      .slice(0, 5)
      .map((f) => `${f.file}:${f.line} ${f.rule}`)
      .join('; '),
  )
}

/** H21: the sample phrases, their fixtures, the worked pair and the proof partner's mocked lines come from one entry each. */
export async function checkSampleData(root) {
  const problems = await sampleDataProblems(root)
  return verdict(
    'H21',
    problems.length === 0,
    problems.length === 0 ? 'every entry pairs up' : `${problems.length} problems`,
    'each sample phrase has English, ja and es from one entry; the worked pair matches its fixture; each proof opener fits its scenario; no partner line repeats',
    problems.slice(0, 3).join('; '),
  )
}

/** Every Group H record that needs no browser and no network. */
export async function secondRepoChecks(root, now = Date.now()) {
  const out = []
  const readme = read(root, 'README.md') ?? ''
  const about = read(root, 'public/about.html') ?? ''
  out.push(checkLlmsTxt(read(root, 'public/llms.txt'), { readme, about }))
  let facts = null
  try {
    facts = await loadFacts(root)
  } catch (err) {
    out.push(rec('H4', 'FAIL', 'facts unreadable', '', String(err.message).split('\n')[0]))
  }
  if (facts) {
    const docs = {
      README: readme,
      article: read(root, 'docs/article.md'),
      about,
      llms: read(root, 'public/llms.txt'),
    }
    out.push(numbersRecord(checkNumbers(docs, facts), false))
  }
  out.push(commitWiring(root))
  const gif = join(root, 'docs/media/demo.gif')
  out.push(checkDemoGif({ readme, size: existsSync(gif) ? statSync(gif).size : null }))
  out.push(
    checkFreshReport('H11', read(root, 'evals/translation/results.md'), now, {
      what: 'evals/translation/results.md',
      command: 'node evals/translation/run.mjs --url <app URL>',
    }),
  )
  out.push(checkSampleQuality(read(root, SAMPLE_QUALITY_FILE), now))
  out.push(checkEvalSentences(read(root, 'evals/translation/sentences.json')))
  out.push(
    checkFreshReport('H16', read(root, 'docs/latency.md'), now, {
      what: 'docs/latency.md',
      command: 'node scripts/measure-latency.mjs --url <app URL>',
    }),
  )
  const project = await import(pathToFileURL(join(root, 'scripts/project-costs.mjs')).href)
  out.push(
    checkCostsDoc(
      read(root, 'docs/costs.md'),
      project.render(),
      project.normalize,
      project.readBlock,
    ),
  )
  let manifest = {}
  try {
    manifest = JSON.parse(read(root, 'public/manifest.webmanifest') ?? '{}')
  } catch {
    // reported below as missing fields
  }
  const bad = checkManifest(manifest)
  out.push(
    rec(
      'H14',
      bad.length ? 'FAIL' : 'PASS',
      bad.length ? bad.join(', ') : 'manifest complete',
      'name, short_name, start_url, display standalone, 192, 512 and maskable icons',
      'service worker and offline shell are checked in the browser tier',
    ),
  )
  out.push(checkHonesty(root))
  out.push(await checkSampleData(root))
  const tests = read(root, 'tests/hostile.test.ts') ?? ''
  out.push(
    rec(
      'H12',
      /repeatable examples/.test(tests) ? 'PASS' : 'FAIL',
      'unit test on the examples store',
      'a unit test that the same example returns identical text and audio',
      'live double fetch runs with --live',
    ),
  )
  return out
}
