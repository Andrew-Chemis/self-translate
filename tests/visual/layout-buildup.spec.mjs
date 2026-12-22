import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  MOBILE,
  cls,
  launch,
  makeEnv,
  openExample,
  same,
  sampleUntil,
  settle,
  shot,
  stableBoxes,
  watchButtons,
} from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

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
    const stopWatching = await watchButtons(e.page)
    await e.page.getByRole('button', { name: 'Build up' }).click()
    await e.page.getByText('Listen', { exact: false }).first().waitFor()
    const record = e.page.getByRole('button', { name: /^Record yourself/ })
    assert.equal(await record.isDisabled(), true, 'the record bar is quiet while Build up runs')
    await settle(e.page)
    const added = await e.page.locator('.chunk.added').boundingBox()
    const dock = await e.page.locator('.dock').boundingBox()
    assert.ok(added.y >= 0 && added.y + added.height <= dock.y, 'the added piece is in view')
    await shot(e, 'buildup-listen')
    const samples = await sampleUntil(
      e.page,
      `({h:${heightOf}, t:Math.round(document.querySelector(".attempt h2").getBoundingClientRect().top+scrollY), b:Math.round(document.querySelector(".buildbtn").getBoundingClientRect().top+scrollY), s:document.querySelector(".status-line.muted")?.textContent})`,
      `/Built up: now say the whole sentence/.test(document.body.textContent)`,
    )
    assert.ok(samples.length > 10, 'sampled the run')
    assert.ok(
      samples.some((s) => /Your turn/.test(s.s ?? '')),
      'saw the repeat phase',
    )
    const watched = await stopWatching()
    assert.deepEqual(watched.bad, [], 'a control moved or resized during Build up')
    assert.deepEqual([...new Set(samples.map((s) => s.h))], [idleHeight], 'card height')
    assert.equal(new Set(samples.map((s) => s.t)).size, 1, 'Your turn heading y')
    assert.equal(new Set(samples.map((s) => s.b)).size, 1, 'Build up button y')
    assert.equal(await e.page.getByRole('button', { name: /^Record yourself/ }).isDisabled(), false)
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

for (const [name, slug] of [
  ['Spanish', 'spanish'],
  ['Italian', 'italian'],
]) {
  describe(`${name} card`, () => {
    it('keeps the mode row height when there is no script toggle', async () => {
      const e = await makeEnv({ browser, ...MOBILE })
      try {
        await openExample(e)
        const ja = await e.rect('.mode-row')
        await e.page.getByRole('radio', { name }).click()
        await e.page.waitForSelector('.phrase .result .playbar')
        await settle(e.page)
        const latin = await e.rect('.mode-row')
        assert.equal(latin.h, ja.h)
        await shot(e, `card-${slug}`)
      } finally {
        await e.close()
      }
    })
  })
}

describe('layout helpers', () => {
  it('compares boxes by value', () => assert.ok(same({ a: 1 }, { a: 1 })))
})
