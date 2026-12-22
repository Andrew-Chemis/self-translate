import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launch, makeEnv } from './helpers.mjs'
import { COMBOS, STATES, axeAvailable, describeViolation, scanCombos, setCombo } from './axe.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

// One test per state: each is opened once and scanned in light and dark at 390 and 1280.
describe(
  'accessibility (axe, wcag 2.1 A and AA, best practice, AAA contrast)',
  { skip: !axeAvailable && 'axe-core missing', concurrency: STATES.length },
  () => {
    for (const [state, open] of STATES) {
      it(`${state} has no axe violations at A, AA or AAA contrast in either scheme at either width`, async () => {
        const [scheme, w, h] = COMBOS[0]
        const e = await makeEnv({ browser, scheme, w, h })
        try {
          await setCombo(e.page, COMBOS[0])
          await open(e)
          const found = await scanCombos(e.page)
          assert.deepEqual(
            found.map(({ where, v }) => `${where}: ${describeViolation(v)}`),
            [],
          )
        } finally {
          await e.close()
        }
      })
    }
  },
)
