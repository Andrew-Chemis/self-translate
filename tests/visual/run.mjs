// Runs the screenshot suite against the built app: `vite preview` serves dist/, the specs drive it
// with Playwright (library only, chromium already installed) and mock every network call.
// Usage: node tests/visual/run.mjs [spec name ...]   (needs `pnpm run build` first)
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { available } from './playwright.mjs'
import { freePort, startPreview } from './preview.mjs'
import { ROOT } from '../../scripts/lib/repo.mjs'

const specDir = fileURLToPath(new URL('.', import.meta.url))
const PORT = process.env.VISUAL_PORT ?? (await freePort())

if (!available) {
  console.log('SKIP visual: the playwright library was not found (set PLAYWRIGHT_MODULE).')
  process.exit(0)
}
if (!existsSync(`${ROOT}dist/index.html`)) {
  console.error('dist/ is missing: run `pnpm run build` first.')
  process.exit(1)
}

const { base, stop } = await startPreview(PORT)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

const specs = readdirSync(specDir)
  .filter((f) => f.endsWith('.spec.mjs'))
  .filter(
    (f) => process.argv.length < 3 || process.argv.slice(2).some((name) => f.startsWith(name)),
  )
  .map((f) => `${specDir}${f}`)
const test = spawn(
  process.execPath,
  [
    '--test',
    `--test-concurrency=${Math.min(specs.length, availableParallelism())}`,
    '--test-timeout=120000',
    ...specs,
  ],
  { cwd: ROOT, stdio: 'inherit', env: { ...process.env, VISUAL_BASE_URL: base } },
)
test.on('exit', (code) => {
  stop()
  process.exit(code ?? 1)
})
