// axe-core (wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice, plus wcag2aaa contrast) over the app states, shared by the screenshot suite and `pnpm grade`.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { openExample, seedDue, settle } from './helpers.mjs'

const require = createRequire(import.meta.url)
let source = null
try {
  source = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
} catch {
  // axe-core is a devDependency; without it the callers report SKIP
}
export const axeAvailable = source !== null

/** The states a visitor can reach without an account; the third item marks a state a live run skips: it spends on a model-backed example, or needs the signed-in mock backend. */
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
  [
    'today-empty',
    async (e) => {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.getByText('No sounds are due').waitFor()
    },
    false,
  ],
  [
    'today-session',
    async (e) => {
      await e.go('/')
      await seedDue(e.page)
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      await e.page.getByRole('button', { name: 'Hear it slowly' }).waitFor()
    },
    true,
  ],
  [
    'proof',
    async (e) => {
      await e.go('/')
      await seedDue(e.page)
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.getByRole('button', { name: 'Take the proof' }).click()
      await e.page.getByRole('button', { name: 'Take the proof' }).click()
      await e.page.getByRole('button', { name: 'Say your reply' }).waitFor()
    },
    true,
  ],
  [
    'sign-in',
    async (e) => {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Sign in' }).click()
      await e.page.getByLabel('Email').waitFor()
    },
    false,
  ],
  // Signed-in states run on the mock backend only, so a live run skips them (the third item).
  [
    'practice',
    async (e) => {
      e.state.signedIn = true
      await e.go('/')
      await e.page.getByRole('button', { name: 'Practice', exact: true }).click()
      await e.page.getByRole('button', { name: /Review \d+ due/ }).waitFor()
    },
    true,
  ],
  [
    'history',
    async (e) => {
      e.state.signedIn = true
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByRole('heading', { name: 'History', exact: true }).waitFor()
    },
    true,
  ],
  [
    'review',
    async (e) => {
      e.state.signedIn = true
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      await e.page
        .locator('.actionbar button', { hasText: 'Got it' })
        .waitFor({ state: 'attached' })
    },
    true,
  ],
  [
    'practice-empty',
    async (e) => {
      e.state.signedIn = true
      e.state.rows = []
      await e.go('/')
      await e.page.getByText('No sentences yet.').waitFor()
    },
    true,
  ],
  [
    'history-empty',
    async (e) => {
      e.state.signedIn = true
      e.state.rows = []
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByText('Nothing saved yet.').waitFor()
    },
    true,
  ],
  [
    'review-empty',
    async (e) => {
      e.state.signedIn = true
      for (const row of e.state.rows) {
        row.practice_again = false
        row.next_review_at = new Date(Date.now() + 5 * 86_400_000).toISOString()
      }
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByRole('button', { name: 'Review due in Today' }).click()
      await e.page.getByText('No sounds are due').waitFor()
    },
    true,
  ],
  [
    'account',
    async (e) => {
      e.state.signedIn = true
      await e.go('/')
      await e.page.getByRole('button', { name: 'Account', exact: true }).click()
      await e.page.getByRole('heading', { name: 'Account', exact: true }).waitFor()
    },
    true,
  ],
]

/** Every tag the gate runs. `wcag2aaa` switches on color-contrast-enhanced (7:1 body, 4.5:1 large). */
export const AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
export const AAA_TAGS = ['wcag2aaa']

/** Violations of any impact on the current page: `{id, impact, count, nodes, aaa}`; `aaa` marks the report-only tier. */
export async function violations(page) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(source)
  await settle(page)
  return page.evaluate(
    async ([tags, aaa]) => {
      const r = await window.axe.run(document, { runOnly: [...tags, ...aaa] })
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        aaa: v.tags.includes('wcag2aaa') && !v.tags.some((t) => tags.includes(t)),
        nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
        count: v.nodes.length,
      }))
    },
    [AA_TAGS, AAA_TAGS],
  )
}

export const describeViolation = (v) =>
  `${v.aaa ? 'AAA ' : ''}${v.id} (${v.impact}, ${v.count}): ${v.nodes.join(' | ')}`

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
    for (const v of await violations(page)) found.push({ where: `${combo[0]} ${combo[1]}`, v })
  }
  return found
}
