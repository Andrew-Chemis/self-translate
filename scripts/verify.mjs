#!/usr/bin/env node
// The check every change passes before it is pushed. Cheapest stage first, stops at the first
// failure. `--quick` skips build, package and the screenshot suite. Needs no network access.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter } from 'node:path'
import { ROOT } from './lib/repo.mjs'

const quick = process.argv.includes('--quick')
const pkg = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8'))
const env = {
  ...process.env,
  PATH: `${ROOT}node_modules/.bin${delimiter}${process.env.PATH}`,
  CI: '1',
}

/** Runs a package.json script string without pnpm, so a hook never reaches for the network. */
const script = (name) => () => run('sh', ['-c', pkg.scripts[name]])
const node =
  (file, ...args) =>
  () =>
    run(process.execPath, [`${ROOT}${file}`, ...args])

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit' }).status ?? 1
}

/** cfn-lint is a separate Python process that only reads one file, so it runs beside the first stages. */
function startCfnLint() {
  const probe = spawnSync('cfn-lint', ['--version'], { env, stdio: 'ignore' })
  if (probe.error || probe.status !== 0) return Promise.resolve({ skipped: true })
  return new Promise((resolve) => {
    const child = spawn('cfn-lint', ['infra/bootstrap.yaml'], { cwd: ROOT, env })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', () => resolve({ code: 1, output: 'cfn-lint could not start' }))
    child.on('close', (code) => resolve({ code: code ?? 1, output }))
  })
}
const cfnResult = startCfnLint()

async function cfnLint() {
  const result = await cfnResult
  if (result.skipped) {
    console.log('SKIP cfn-lint: the binary is not installed (pip install cfn-lint).')
    return 0
  }
  if (result.output) process.stdout.write(result.output)
  return result.code
}

function visual() {
  if (!existsSync(`${ROOT}dist/index.html`)) {
    console.error('dist/ is missing: the build stage did not run.')
    return 1
  }
  return run(process.execPath, [`${ROOT}tests/visual/run.mjs`])
}

const stages = [
  ['format:check', script('format:check')],
  ['lint', script('lint')],
  ['typecheck', script('typecheck')],
  ['unit tests', script('test')],
  ['build', script('build'), 'full'],
  ['package', script('package'), 'full'],
  ['cfn-lint infra/bootstrap.yaml', cfnLint],
  ['amplify.jsonc trailing commas', node('scripts/check-jsonc.mjs')],
  ['secrets, account IDs, emails', node('scripts/check-secrets.mjs')],
  ['hackathon rules', node('scripts/check-hackathon.mjs')],
  ['prose: history, filler, emojis', node('scripts/check-prose.mjs')],
  ['screenshot suite', visual, 'full'],
]

const started = Date.now()
const timings = []
for (const [i, [name, fn, scope]] of stages.entries()) {
  const label = `[${i + 1}/${stages.length}] ${name}`
  if (quick && scope === 'full') {
    console.log(`\n${label}: skipped by --quick`)
    continue
  }
  console.log(`\n${label}`)
  const t0 = Date.now()
  const code = await fn()
  const seconds = ((Date.now() - t0) / 1000).toFixed(1)
  if (code !== 0) {
    console.error(`\nverify FAILED at stage ${i + 1} (${name}) after ${seconds}s.`)
    process.exit(code)
  }
  timings.push(`${name}: ${seconds}s`)
}
console.log(
  `\nverify passed${quick ? ' (--quick)' : ''} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
)
console.log(timings.map((t) => `  ${t}`).join('\n'))
