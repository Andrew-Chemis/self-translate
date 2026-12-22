// The suite uses the pre-installed Playwright library (no @playwright/test, no browser download).
// It is not a package.json dependency, so it is found here: the project, NODE_PATH, then the
// global install next to the running node.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const here = createRequire(import.meta.url)
const candidates = [
  ...(process.env.PLAYWRIGHT_MODULE ? [process.env.PLAYWRIGHT_MODULE] : []),
  'playwright',
  ...(process.env.NODE_PATH ?? '')
    .split(':')
    .filter(Boolean)
    .map((p) => join(p, 'playwright')),
  join(dirname(dirname(process.execPath)), 'lib', 'node_modules', 'playwright'),
  '/opt/node22/lib/node_modules/playwright',
]

function resolve() {
  for (const c of candidates) {
    try {
      return here(c)
    } catch {
      // try the next place
    }
  }
  return null
}

const lib = resolve()
export const available = lib !== null
export const chromium = lib?.chromium
