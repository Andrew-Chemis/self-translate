#!/usr/bin/env node
// The check every change passes before it is pushed. Independent stages run side by side and are
// reported in stage order; the first failure in that order stops the run. `--quick` skips build,
// package and the screenshot suite. The quick form needs no network access; the full form audits
// the production dependencies and skips that stage with a message when the network is unreachable.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter } from 'node:path'
import { parseArgs } from 'node:util'
import { ROOT } from './lib/repo.mjs'

const { quick } = parseArgs({ options: { quick: { type: 'boolean', default: false } } }).values
const pkg = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8'))
const env = {
  ...process.env,
  PATH: `${ROOT}node_modules/.bin${delimiter}${process.env.PATH}`,
  CI: '1',
}

const running = new Set()

/** Runs a command with its output captured, so stages that overlap do not interleave. */
function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, env })
    running.add(child)
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', () => {
      running.delete(child)
      resolve({ code: 1, output: `${output}${cmd} could not start\n` })
    })
    child.on('close', (code) => {
      running.delete(child)
      resolve({ code: code ?? 1, output })
    })
  })
}

/** Runs a package.json script string without pnpm, so a hook never reaches for the network. */
const script = (name) => () => run('sh', ['-c', pkg.scripts[name]])
const node =
  (file, ...args) =>
  () =>
    run(process.execPath, [`${ROOT}${file}`, ...args])

function cfnLint() {
  const probe = spawnSync('cfn-lint', ['--version'], { env, stdio: 'ignore' })
  if (probe.error || probe.status !== 0) {
    return Promise.resolve({
      code: 0,
      output: 'SKIP cfn-lint: the binary is not installed (pip install cfn-lint).\n',
    })
  }
  return run('cfn-lint', ['infra/bootstrap.yaml'])
}

const OFFLINE =
  /ERR_PNPM_AUDIT_BAD_RESPONSE|ERR_PNPM_FETCH|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|error sending request|fetch failed/

/** High and critical advisories in the production dependencies; offline is a skip, not a pass. */
async function audit() {
  const result = await run('pnpm', ['audit', '--prod', '--audit-level', 'high'])
  if (result.code !== 0 && OFFLINE.test(result.output)) {
    return {
      code: 0,
      output:
        'SKIP pnpm audit: the audit endpoint is unreachable (offline). Run it with a network.\n',
    }
  }
  return result
}

function visual() {
  if (!existsSync(`${ROOT}dist/index.html`)) {
    return Promise.resolve({ code: 1, output: 'dist/ is missing: the build stage did not run.\n' })
  }
  return run(process.execPath, [`${ROOT}tests/visual/run.mjs`])
}

// A stage starts when its phase does; stages of one phase run together, phases run in order.
// `full` stages are skipped by --quick.
const stages = [
  { name: 'format:check', start: script('format:check'), phase: 1 },
  { name: 'lint', start: script('lint'), phase: 1 },
  { name: 'typecheck', start: script('typecheck'), phase: 1 },
  { name: 'unit tests', start: script('test'), phase: 1 },
  { name: 'cfn-lint infra/bootstrap.yaml', start: cfnLint, phase: 1 },
  { name: 'amplify.jsonc trailing commas', start: node('scripts/check-jsonc.mjs'), phase: 1 },
  { name: 'secrets, account IDs, emails', start: node('scripts/check-secrets.mjs'), phase: 1 },
  { name: 'hackathon rules', start: node('scripts/check-hackathon.mjs'), phase: 1 },
  {
    name: 'honesty: no pronunciation-grade claims',
    start: node('scripts/check-honesty.mjs'),
    phase: 1,
  },
  { name: 'prose: history, filler, emojis', start: node('scripts/check-prose.mjs'), phase: 1 },
  { name: 'knip: unused files, exports, dependencies', start: script('knip'), phase: 1 },
  { name: 'pnpm audit --prod (high and critical)', start: audit, phase: 1, full: true },
  { name: 'build', start: script('build'), phase: 2, full: true },
  { name: 'bundle budget', start: node('scripts/check-bundle.mjs'), phase: 3, full: true },
  { name: 'package', start: script('package'), phase: 3, full: true },
  { name: 'screenshot suite', start: visual, phase: 3, full: true },
]

const started = Date.now()
const timings = []
const seconds = (since) => ((Date.now() - since) / 1000).toFixed(1)

for (const phase of [1, 2, 3]) {
  const members = stages.map((stage, i) => ({ ...stage, i })).filter((s) => s.phase === phase)
  const launched = members.map((s) => {
    if (quick && s.full) return Promise.resolve({ skipped: true })
    const t0 = Date.now()
    return s.start().then((result) => ({ ...result, took: seconds(t0) }))
  })
  for (const [k, s] of members.entries()) {
    const { code, output, took, skipped } = await launched[k]
    console.log(`\n[${s.i + 1}/${stages.length}] ${s.name}${skipped ? ': skipped by --quick' : ''}`)
    if (skipped) continue
    if (output) process.stdout.write(output.endsWith('\n') ? output : `${output}\n`)
    if (code !== 0) {
      for (const child of running) child.kill()
      console.error(`\nverify FAILED at stage ${s.i + 1} (${s.name}) after ${took}s.`)
      process.exit(code)
    }
    timings.push(`${s.name}: ${took}s`)
  }
}

console.log(`\nverify passed${quick ? ' (--quick)' : ''} in ${seconds(started)}s`)
console.log(timings.map((t) => `  ${t}`).join('\n'))
