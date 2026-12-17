// axe-core (wcag2a and wcag2aa) over six app states, shared by the screenshot suite and `pnpm grade`.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { openExample, settle } from './helpers.mjs'

const require = createRequire(import.meta.url)
let source = null
try {
  source = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
} catch {
  // axe-core is a devDependency; without it the callers report SKIP
}
export const axeAvailable = source !== null

/** The states a visitor can reach without an account; the third item marks a state that opens a model-backed example (a live run spends on it). */
export const STATES = [
  ['try-list', async (e) => e.go('/'), false],
  ['example-learn', async (e) => openExample(e), true],
  [
    'say-it-recording',
    async (e) => {
      await openExample(e)
      await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await e.page.locator('.sayit .record').click()
      await e.page.getByText('Listening ·').waitFor() // the active (red) recording button
    },
    true,
  ],
  [
    'own-sentence',
    async (e) => {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
      await e.page.waitForSelector('.record')
    },
    false,
  ],
  [
    'costs',
    async (e) => {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.getByRole('heading', { level: 2 }).first().waitFor()
    },
    false,
  ],
  [
    'privacy',
    async (e) => {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Privacy and help' }).click()
      await e.page.getByRole('heading', { name: 'Privacy and help' }).waitFor()
    },
    false,
  ],
]

/** Serious and critical violations on the current page: `{id, impact, count, nodes}`. */
export async function seriousViolations(page) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ content: source })
  await settle(page)
  const found = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })
    return r.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
        count: v.nodes.length,
      }))
  })
  return found
}

export const describeViolation = (v) => `${v.id} (${v.impact}, ${v.count}): ${v.nodes.join(' | ')}`

/** Both colour schemes at both widths, in the order that needs the fewest changes. */
export const COMBOS = [
  ['light', 390, 844],
  ['dark', 390, 844],
  ['dark', 1280, 800],
  ['light', 1280, 800],
]

export const setCombo = async (page, [scheme, w, h]) => {
  await page.emulateMedia({ colorScheme: scheme })
  await page.setViewportSize({ width: w, height: h })
}

/**
 * Scans the page as it is in every combo (colour scheme and width change on the open page, so a
 * state is opened once, not four times). Leaves the page in the last combo.
 */
export async function scanCombos(page) {
  const found = []
  for (const combo of COMBOS) {
    await setCombo(page, combo)
    for (const v of await seriousViolations(page))
      found.push({ where: `${combo[0]} ${combo[1]}`, v })
  }
  return found
}
