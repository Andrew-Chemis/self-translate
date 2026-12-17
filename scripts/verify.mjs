#!/usr/bin/env node
// The check every change passes before it is pushed. Cheapest stage first, stops at the first
// failure. `--quick` skips build, package and the screenshot suite. Needs no network access.
// The read-only checks (cfn-lint, amplify.jsonc, secrets, hackathon rules) start at once and are
// reported at their own stage, so the order and the stop-at-first-failure rule are unchanged.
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

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit' }).status ?? 1
}

/**
 * Starts a read-only check now and returns what its stage prints and returns later. These checks
 * only read files, so they run beside the first stages and cost no wall time of their own.
 */
function inBackground(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, env })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', () => resolve({ code: 1, output: `${cmd} could not start\n` }))
    child.on('close', (code) => resolve({ code: code ?? 1, output }))
  })
}
const later = (promise) => async () => {
  const { code, output } = await promise
  process.stdout.write(output)
  return code
}
const nodeBackground = (file) => later(inBackground(process.execPath, [`${ROOT}${file}`]))

const cfnProbe = spawnSync('cfn-lint', ['--version'], { env, stdio: 'ignore' })
const cfnLint =
  cfnProbe.error || cfnProbe.status !== 0
    ? () => {
        console.log('SKIP cfn-lint: the binary is not installed (pip install cfn-lint).')
        return 0
      }
    : later(inBackground('cfn-lint', ['infra/bootstrap.yaml']))
const jsonc = nodeBackground('scripts/check-jsonc.mjs')
const secrets = nodeBackground('scripts/check-secrets.mjs')
const hackathon = nodeBackground('scripts/check-hackathon.mjs')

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
  ['amplify.jsonc trailing commas', jsonc],
  ['secrets, account IDs, emails', secrets],
  ['hackathon rules', hackathon],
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
