// The browser's Back button, which is the back gesture on a phone: it closes what is open before it leaves the app.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MOBILE, launch, makeEnv, openExample, openLanding } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

async function withEnv(opts, run) {
  const e = await makeEnv({ browser, ...MOBILE, ...opts })
  try {
    await run(e, e.page)
  } finally {
    await e.close()
  }
}
const tab = (page, name) => page.getByRole('button', { name, exact: true })

describe('browser Back', () => {
  it('returns from a sample to the list, each time one is opened', () =>
    withEnv({}, async (e, page) => {
      await openExample(e)
      await page.goBack()
      await page.locator('.example-btn').first().waitFor()
      await page.locator('.example-btn').first().click()
      await page.locator('.phrase').waitFor()
      await page.goBack()
      await page.locator('.example-btn').first().waitFor()
      assert.equal(await page.locator('.phrase').count(), 0)
    }))

  it('works after a phrase was closed on the page, without piling up history', () =>
    withEnv({}, async (e, page) => {
      await openExample(e)
      const entries = await page.evaluate(() => history.length)
      for (let i = 0; i < 3; i++) {
        await page.getByRole('button', { name: 'New sentence' }).click()
        await page.locator('.example-btn').first().click()
        await page.locator('.phrase').waitFor()
      }
      assert.equal(await page.evaluate(() => history.length), entries)
      await page.goBack()
      await page.locator('.example-btn').first().waitFor()
    }))

  it('returns from a sentence typed on the landing page, with the words still in the field', () =>
    withEnv({ firstVisit: true }, async (e, page) => {
      await openLanding(e)
      await page.locator('textarea').fill('Thank you very much.')
      await page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await page.locator('.phrase').waitFor()
      await page.goBack()
      await page.locator('.practice').waitFor()
      assert.equal(await page.locator('textarea').inputValue(), 'Thank you very much.')
    }))

  it('closes a saved phrase, then History, one at a time', () =>
    withEnv({ signedIn: true }, async (e, page) => {
      await e.go('/')
      await tab(page, 'History').click()
      await page.getByRole('button', { name: 'Details' }).first().click()
      await page.locator('.phrase').waitFor()
      await page.goBack()
      await page.locator('.row-card').first().waitFor()
      await page.goBack()
      await page.locator('.practice').waitFor()
    }))

  it('returns from Privacy to the tab it was opened from', () =>
    withEnv({}, async (e, page) => {
      await e.go('/')
      await tab(page, 'Today').click()
      await tab(page, 'Privacy and help').click()
      await page.getByRole('heading', { name: 'What is stored' }).waitFor()
      await page.goBack()
      assert.equal(await tab(page, 'Today').getAttribute('aria-current'), 'page')
      await page.goBack()
      await page.locator('.practice').waitFor()
    }))
})
