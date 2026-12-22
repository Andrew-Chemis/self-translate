#!/usr/bin/env node
// Checks the repo against the AWS "Amplify Your Ideas" entry rules that a repository can show:
// an OSI license, a README with the pieces judges look for, no account ID, an anonymous Speak screen (checked against the real app),
// and the default caps. Pass --final to turn the "app URL not set yet" warning into a failure.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { repoChecks } from './grade/checks-repo.mjs'
import { secondRepoChecks } from './grade/checks-second.mjs'
import { ROOT, SKIP_SCAN, readText, repoFiles, scanText } from './lib/repo.mjs'

const read = (file) => readFileSync(`${ROOT}${file}`, 'utf8')

export function checkLicense(license) {
  const problems = []
  if (!/^MIT License/m.test(license))
    problems.push('LICENSE is not the MIT License (an OSI license)')
  if (!/Permission is hereby granted, free of charge/.test(license))
    problems.push('LICENSE has no MIT grant text')
  return problems
}

export function checkReadme(readme, { final = false } = {}) {
  const problems = []
  const warnings = []
  const live = readme.match(/^\**Live app\**:?\s*(.*)$/im)
  if (!live) problems.push('README has no "Live app:" line with the app URL')
  else if (!/https?:\/\/\S+/.test(live[1])) {
    ;(final ? problems : warnings).push(
      'README "Live app:" has no URL yet (set it after the first deploy)',
    )
  }
  if (!/^#{2,3} .*(run|local development|getting started)/im.test(readme))
    problems.push('README has no section on how to run it')
  if (!/^#{2,3} .*architecture/im.test(readme)) problems.push('README has no architecture section')
  if (!/^#{2,3} .*cost/im.test(readme)) problems.push('README has no cost section')
  if (!/Amplify Your Ideas/.test(readme))
    problems.push('README does not name the competition ("Amplify Your Ideas")')
  if (!/#AWSAmplifyCompetition/.test(readme))
    problems.push('README does not carry the #AWSAmplifyCompetition tag')
  return { problems, warnings }
}

/**
 * The routes Speak uses without an account must not demand a session: build the real app with
 * fake dependencies and send each one an anonymous POST.
 */
export async function checkAnonymousAccess() {
  // Bundled first: the server's AWS dependencies do not all resolve under plain Node ESM.
  const { build } = await import('esbuild')
  const out = await build({
    stdin: {
      contents: `export { createApp } from './server/app.ts'
export { loadConfig } from './server/config.ts'
export { InMemoryExampleStore } from './server/services/db.ts'
export { InMemoryUsageStore } from './server/services/usage.ts'`,
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    banner: {
      js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
    },
    logLevel: 'silent',
  })
  const dir = mkdtempSync(join(tmpdir(), 'hackathon-'))
  let mod
  try {
    const file = join(dir, 'app.mjs')
    writeFileSync(file, out.outputFiles[0].text)
    mod = await import(pathToFileURL(file).href)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const { createApp, loadConfig, InMemoryExampleStore, InMemoryUsageStore } = mod
  const gloss = [{ word: 'hola', reading: '', romaji: '', meaning: 'hello', chunk: 0 }]
  const translation = { natural: 'hola', literal: 'hello', gloss }
  const app = createApp({
    config: { ...loadConfig({}), ipRequestsPerMinute: 0 },
    translate: async () => translation,
    meaning: async () => ({ understood: false }),
    speak: async () => ({ audioBase64: 'QUJD', voiceId: 'Lupe', marks: null, durationMs: 500 }),
    presignTranscribe: async () => 'wss://transcribe.invalid/x',
    check: async () => ({ back_translation: 'hello', verdict: 'correct', note: 'ok' }),
    proofTurn: async () => ({ line: 'hola', used: [], missed: [] }),
    usage: new InMemoryUsageStore(),
    examples: new InMemoryExampleStore(),
    accounts: { delete: async () => false },
    users: {
      open: async () => {
        throw new Error('anonymous requests must not open a session')
      },
    },
    pingBackend: async () => 'ok',
  })
  const routes = {
    '/api/examples': { phraseId: 'b-nice-to-meet-you', targetLang: 'es' },
    '/api/phrases': { english: 'Hello', targetLang: 'es' },
    '/api/check': { english: 'Hello', transcript: 'hola', lang: 'es' },
    '/api/proof/turn': { scenario: 'A cafe', lang: 'es', turns: [], reply: '', parts: [] },
    '/api/transcribe-url': { language: 'es-US' },
    '/api/speech': { english: 'Hello', natural: 'hola', literal: 'hello', gloss, targetLang: 'es' },
  }
  const problems = []
  const quiet = console.warn
  console.warn = () => {}
  try {
    for (const [path, body] of Object.entries(routes)) {
      const res = await app.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.status === 401) problems.push(`${path} requires sign-in; Speak must stay anonymous`)
      else if (res.status >= 500)
        problems.push(`${path} answered ${res.status} to an anonymous POST`)
    }
  } finally {
    console.warn = quiet
  }
  return problems
}

export async function checkGuards() {
  const problems = []
  const { loadConfig } = await import('../server/config.ts')
  const config = loadConfig({})
  for (const name of ['caps', 'presignCaps', 'exampleCaps', 'checkCaps', 'proofCaps']) {
    const caps = config[name]
    if (!caps) problems.push(`config has no ${name}`)
    else if (
      ![caps.perUser, caps.total, caps.anonymous].every((n) => Number.isInteger(n) && n > 0)
    ) {
      problems.push(`config ${name} must be positive numbers`)
    }
  }
  if (!(config.maxSavedPhrases > 0)) problems.push('MAX_SAVED_PHRASES default must be set above 0')
  if (!(config.anonymousProofPerIpDaily > 0))
    problems.push('the anonymous proof per-IP daily cap default must be on')
  if (!(config.anonymousCheckPerIpDaily > 0))
    problems.push('the anonymous /api/check per-IP daily cap default must be on')
  if (!(config.ipRequestsPerMinute > 0)) problems.push('the per-IP rate limit default must be on')
  return problems
}

function noAccountId() {
  const problems = []
  for (const file of repoFiles()) {
    if (SKIP_SCAN.test(file)) continue
    const text = readText(file)
    if (text === null) continue
    for (const f of scanText(text)) {
      if (f.rule.startsWith('12-digit'))
        problems.push(`${file}:${f.line}: looks like an account ID: ${f.match}`)
    }
  }
  return problems
}

/** The grader's checks that need no network and no browser: the raw HTML, README and article shape, services, evidence. */
const GRADER_IDS = new Set([
  'A3',
  'E3',
  'G1',
  'G2',
  'G4',
  'G2a',
  'B2',
  'B3',
  'B4',
  'B5',
  'B6',
  'D5',
  'F1',
  'F2',
  'F5',
  'F6',
])
/** B6 and the video TODO wait on the owner, so they warn here; `pnpm grade` still scores them. */
const OWNER_ACTION = new Set(['B6', 'G2a'])

export function graderProblems() {
  const problems = []
  const warnings = []
  for (const r of repoChecks(ROOT)) {
    if (!GRADER_IDS.has(r.id) || r.status === 'PASS') continue
    const text = `grader ${r.id}: ${r.value} (needs: ${r.threshold})${r.evidence ? ` - ${r.evidence}` : ''}`
    ;(r.status === 'FAIL' && !OWNER_ACTION.has(r.id) ? problems : warnings).push(text)
  }
  return { problems, warnings }
}

/** Group H repo checks (llms.txt, numbers agree, manifest, costs doc, eval files); about 50 ms in all. */
export async function secondProblems() {
  const problems = []
  const warnings = []
  for (const r of await secondRepoChecks(ROOT)) {
    if (r.status === 'PASS') continue
    const text = `grader ${r.id}: ${r.value} (needs: ${r.threshold})${r.evidence ? ` - ${r.evidence}` : ''}`
    ;(r.status === 'FAIL' ? problems : warnings).push(text)
  }
  return { problems, warnings }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { final } = parseArgs({ options: { final: { type: 'boolean', default: false } } }).values
  const problems = []
  const warnings = []
  problems.push(...checkLicense(read('LICENSE')))
  const readme = checkReadme(read('README.md'), { final })
  problems.push(...readme.problems)
  warnings.push(...readme.warnings)
  problems.push(...noAccountId())
  const grader = graderProblems()
  problems.push(...grader.problems)
  warnings.push(...grader.warnings)
  const second = await secondProblems()
  problems.push(...second.problems)
  warnings.push(...second.warnings)
  problems.push(...(await checkAnonymousAccess()))
  problems.push(...(await checkGuards()))
  const pkg = JSON.parse(read('package.json'))
  if (pkg.license !== 'MIT') problems.push('package.json license must be "MIT"')
  for (const w of warnings) console.warn(`WARN ${w}`)
  if (problems.length === 0) {
    console.log(
      'Hackathon rules: OK (license, README, no account ID, anonymous Speak, default caps, grader text checks).',
    )
  } else {
    for (const p of problems) console.error(`FAIL ${p}`)
    process.exit(1)
  }
}
