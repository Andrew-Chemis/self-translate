import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  cls,
  makeEnv,
  openExample,
  recordCount,
  settle,
  shot,
  stableBoxes,
  wrappedButtons,
} from './helpers.mjs'

/** The layout-stability checks for one viewport; `browser()` returns the spec file's browser. */
export function layoutStability(name, vp, browser) {
  describe(`layout stability at ${name}`, () => {
    let e
    before(async () => {
      e = await makeEnv({ browser: browser(), ...vp })
      await openExample(e)
    })
    after(async () => e.close())

    it('shows the card idle with every control inside the viewport', async () => {
      await shot(e, `card-idle-${name}`)
      const inside = await e.page.evaluate(() =>
        ['.playbar', '.buildbtn', '.mode-row', '.literal'].map((q) => {
          const r = document.querySelector(q)?.getBoundingClientRect()
          return r ? [q, r.top >= 0, r.bottom <= innerHeight] : [q, false, false]
        }),
      )
      for (const [q, top, bottom] of inside) assert.ok(top && bottom, `${q} is in the viewport`)
    })

    it('collapses the example list while a phrase is open', async () => {
      assert.equal(await e.page.locator('.examples').count(), 0)
      assert.equal(await e.page.getByRole('button', { name: 'New sentence' }).count(), 1)
    })

    it('moves nothing, by 0 px, before, during and after play and from Normal to Slow', async () => {
      const rest = await stableBoxes(e)
      const bars = e.page.locator('.playbar [role=radio]')
      await bars.nth(0).click()
      await e.page.waitForSelector('.playbar .bars')
      await settle(e.page)
      const during = await stableBoxes(e)
      await shot(e, `playing-normal-${name}`)
      assert.deepEqual(during, rest, 'Normal playing')
      await bars.nth(1).click()
      await bars.nth(1).locator('.bars').waitFor()
      await settle(e.page)
      const slow = await stableBoxes(e)
      await shot(e, `playing-slow-${name}`)
      assert.deepEqual(slow, rest, 'Slow playing')
      assert.equal(await e.page.locator('.playbar .bars').count(), 1, 'one playing indicator')
      await e.page.waitForSelector('.playbar .bars', { state: 'detached', timeout: 9000 })
      assert.deepEqual(await stableBoxes(e), rest, 'after play')
      assert.equal(await e.page.getByText('Playing', { exact: true }).isVisible(), false)
    })

    it('does not move anything when a word is tapped', async () => {
      const rest = await stableBoxes(e)
      await e.page.locator('.sentence-word').last().click()
      await e.page.waitForSelector('.sentence-word.now')
      await settle(e.page)
      await shot(e, `word-tapped-${name}`)
      assert.deepEqual(await stableBoxes(e), rest)
    })

    it('has at most one .record on the page and no wrapped button text', async () => {
      assert.ok((await recordCount(e.page)) <= 1)
      assert.deepEqual(await wrappedButtons(e.page), [])
    })

    it('keeps the layout-shift sum under 0.01 across these interactions', async () => {
      assert.ok((await cls(e.page)) < 0.01, `CLS ${await cls(e.page)}`)
    })
  })
}
