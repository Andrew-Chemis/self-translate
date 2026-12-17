import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launch, makeEnv } from './helpers.mjs'
import { STATES, axeAvailable, describeViolation, seriousViolations } from './axe.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const VIEWPORTS = [
  ['390', { w: 390, h: 844 }],
  ['1280', { w: 1280, h: 800 }],
]

describe(
  'accessibility (axe, wcag2a and wcag2aa)',
  { skip: !axeAvailable && 'axe-core missing' },
  () => {
    for (const scheme of ['light', 'dark']) {
      for (const [name, vp] of VIEWPORTS) {
        it(`has no serious or critical issues at ${name} in ${scheme}`, async () => {
          const e = await makeEnv({ browser, scheme, ...vp })
          try {
            const problems = []
            for (const [state, open] of STATES) {
              await open(e)
              for (const v of await seriousViolations(e.page))
                problems.push(`${state}: ${describeViolation(v)}`)
            }
            assert.deepEqual(problems, [])
          } finally {
            await e.close()
          }
        })
      }
    }
  },
)
