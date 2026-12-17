// Runs the screenshot suite against the built app: `vite preview` serves dist/, the specs drive it
// with Playwright (library only, chromium already installed) and mock every network call.
// Usage: node tests/visual/run.mjs   (needs `pnpm run build` first)
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { available } from './playwright.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const specDir = fileURLToPath(new URL('.', import.meta.url))
/** A free port, so a leftover preview server or a parallel run cannot collide. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, 'localhost', () => {
      const { port } = probe.address()
      probe.close(() => resolve(String(port)))
    })
  })
const PORT = process.env.VISUAL_PORT ?? (await freePort())
const base = `http://localhost:${PORT}`

if (!available) {
  console.log('SKIP visual: the playwright library was not found (set PLAYWRIGHT_MODULE).')
  process.exit(0)
}
if (!existsSync(`${root}dist/index.html`)) {
  console.error('dist/ is missing: run `pnpm run build` first.')
  process.exit(1)
}

const preview = spawn(
  process.execPath,
  [
    `${root}node_modules/vite/bin/vite.js`,
    'preview',
    '--port',
    PORT,
    '--strictPort',
    '--host',
    'localhost',
  ],
  { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
)
let stopped = false
const stop = () => {
  if (stopped) return
  stopped = true
  preview.kill('SIGTERM')
}
process.on('exit', stop)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

async function ready() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('vite preview did not start')
}

await ready()
const specs = readdirSync(specDir)
  .filter((f) => f.endsWith('.spec.mjs'))
  .map((f) => `${specDir}${f}`)
const test = spawn(
  process.execPath,
  [
    '--test',
    `--test-concurrency=${Math.min(specs.length, availableParallelism())}`,
    '--test-timeout=120000',
    ...specs,
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, VISUAL_BASE_URL: base } },
)
test.on('exit', (code) => {
  stop()
  process.exit(code ?? 1)
})
