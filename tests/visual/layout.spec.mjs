import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  DESKTOP,
  MOBILE,
  cls,
  launch,
  makeEnv,
  openExample,
  recordCount,
  sampleUntil,
  same,
  shot,
  stableBoxes,
  wrappedButtons,
} from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

for (const [name, vp] of [
  ['390x844', MOBILE],
  ['1280x800', DESKTOP],
]) {
  describe(`layout stability at ${name}`, () => {
    let e
    before(async () => {
      e = await makeEnv({ browser, ...vp })
      await openExample(e)
    })
    after(async () => e.close())

    it('shows the card idle with every control inside the viewport', async () => {
      await shot(e, `card-idle-${name}`)
      const inside = await e.page.evaluate(() =>
        ['.playbar', '.buildbtn', '.mode-row', '.tabs'].map((q) => {
          const r = document.querySelector(q)?.getBoundingClientRect()
          return r ? [q, r.top >= 0, r.bottom <= innerHeight] : [q, false, false]
        }),
      )
      for (const [q, top, bottom] of inside) assert.ok(top && bottom, `${q} is in the viewport`)
    })

    it('collapses the example list while a phrase is open', async () => {
      assert.equal(await e.page.locator('.examples').count(), 0)
      assert.equal(await e.page.getByRole('button', { name: '< Examples' }).count(), 1)
    })

    it('moves nothing, by 0 px, before, during and after play and from Normal to Slow', async () => {
      const rest = await stableBoxes(e)
      const bars = e.page.locator('.playbar [role=radio]')
      await bars.nth(0).click()
      await e.page.waitForSelector('.playbar .bars')
      await e.page.waitForTimeout(400)
      const during = await stableBoxes(e)
      await shot(e, `playing-normal-${name}`)
      assert.deepEqual(during, rest, 'Normal playing')
      await bars.nth(1).click()
      await e.page.waitForTimeout(400)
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
      await e.page.waitForTimeout(150)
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

describe('Build up', () => {
  let e
  before(async () => {
    e = await makeEnv({ browser, ...MOBILE })
    await openExample(e)
  })
  after(async () => e.close())

  it('keeps the card height and every box constant through a whole Build up', async () => {
    const idle = await stableBoxes(e)
    const heightOf =
      '(()=>{const r=document.querySelector(".phrase").getBoundingClientRect();return Math.round(r.height*10)/10})()'
    const idleHeight = await e.page.evaluate(heightOf)
    await e.page.getByRole('button', { name: 'Build up' }).click()
    await e.page.getByText('Listen', { exact: false }).first().waitFor()
    await shot(e, 'buildup-listen')
    const samples = await sampleUntil(
      e.page,
      `({h:${heightOf}, t:Math.round(document.querySelector(".attempt h3").getBoundingClientRect().top+scrollY), b:Math.round(document.querySelector(".buildbtn").getBoundingClientRect().top+scrollY), s:document.querySelector(".status-line.muted")?.textContent})`,
      `/Finished/.test(document.body.textContent)`,
    )
    assert.ok(samples.length > 10, 'sampled the run')
    assert.ok(
      samples.some((s) => /Your turn/.test(s.s ?? '')),
      'saw the repeat phase',
    )
    assert.deepEqual([...new Set(samples.map((s) => s.h))], [idleHeight], 'card height')
    assert.equal(new Set(samples.map((s) => s.t)).size, 1, 'Your turn heading y')
    assert.equal(new Set(samples.map((s) => s.b)).size, 1, 'Build up button y')
    await shot(e, 'buildup-done')
    assert.deepEqual(await stableBoxes(e), idle, 'after Build up')
    assert.ok((await cls(e.page)) < 0.01, `CLS ${await cls(e.page)}`)
  })

  it('keeps the Repeat and Next row mounted, disabled outside the repeat phase', async () => {
    const row = e.page.locator('.buildsteps .btn')
    assert.equal(await row.count(), 2)
    assert.equal(await row.first().isDisabled(), true)
  })

  it('waits for a tap in manual mode with the row enabled and the height unchanged', async () => {
    const height = await e.page.evaluate(
      () => document.querySelector('.phrase').getBoundingClientRect().height,
    )
    await e.page.getByLabel('Wait for my tap before the next step').check()
    await e.page.getByRole('button', { name: 'Build up' }).click()
    await e.page
      .getByRole('button', { name: 'Next step' })
      .and(e.page.locator(':enabled'))
      .waitFor({ timeout: 8000 })
    await shot(e, 'buildup-repeat')
    const now = await e.page.evaluate(
      () => document.querySelector('.phrase').getBoundingClientRect().height,
    )
    assert.equal(now, height)
    await e.page.getByRole('button', { name: 'Stop' }).click()
  })
})

describe('Spanish card', () => {
  it('keeps the mode row height when there is no script toggle', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      const ja = await e.rect('.mode-row')
      await e.page.getByRole('radio', { name: 'Spanish' }).click()
      await e.page.waitForSelector('.phrase .result .playbar')
      await e.page.waitForTimeout(500)
      const es = await e.rect('.mode-row')
      assert.equal(es.h, ja.h)
      await shot(e, 'card-spanish')
    } finally {
      await e.close()
    }
  })
})

describe('layout helpers', () => {
  it('compares boxes by value', () => assert.ok(same({ a: 1 }, { a: 1 })))
})
