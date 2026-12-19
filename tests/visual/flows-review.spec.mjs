import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launch, MOBILE, makeEnv, recordCount, settle, shot, wrappedButtons } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

describe('Review', () => {
  it('opens on Say it with Again and Got it docked inside the viewport', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      const gotIt = e.page.locator('.actionbar button', { hasText: 'Got it' })
      await gotIt.waitFor({ state: 'attached' })
      assert.equal(await gotIt.evaluate((n) => getComputedStyle(n).visibility), 'hidden')
      assert.equal(
        await e.page.getByText(/^(Item|Saved sentence|Phrase) \d+ of \d+/).count(),
        1,
        'one counter',
      )
      await e.page.locator('.phrase .sayit').waitFor()
      await settle(e.page)
      await shot(e, 'review-phrase-1')
      const inside = await e.page.evaluate(() =>
        ['Again', 'Got it'].map((name) => {
          const b = [...document.querySelectorAll('.actionbar button')].find(
            (x) => x.textContent === name,
          )
          const r = b.getBoundingClientRect()
          return r.top >= 0 && r.bottom <= innerHeight
        }),
      )
      assert.deepEqual(inside, [true, true])
      assert.ok((await recordCount(e.page)) <= 1)
      // The bar is above the tab bar and does not cover it.
      const bar = await e.rect('.actionbar')
      const nav = await e.rect('.tabbar')
      assert.ok(bar.y + bar.h <= nav.y + 0.5)
      assert.deepEqual(await wrappedButtons(e.page), [])
    } finally {
      await e.close()
    }
  })

  it('suggests a grade after Say it and says when the next phrase is due', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      await e.page.locator('.phrase .sayit').waitFor()
      e.state.ws.final = 'こんにちは'
      await e.page.getByRole('button', { name: 'Type it instead' }).click()
      await e.page.getByLabel(/Type your answer/).fill('xyz')
      e.state.checkResult = { back_translation: 'Hello.', verdict: 'off', note: '' }
      await e.page.getByRole('button', { name: 'Check', exact: true }).click()
      await e.page.locator('.grade:not(:empty)').waitFor()
      assert.equal(
        await e.page.getByRole('button', { name: 'Again' }).getAttribute('aria-pressed'),
        'true',
      )
      await e.page.getByRole('button', { name: 'Again' }).click()
      await e.page.getByText(/Last phrase: back in/).waitFor()
    } finally {
      await e.close()
    }
  })
})

describe('History', () => {
  it('is a list; Details opens the phrase full screen with Delete in its header', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.locator('.row-card').first().waitFor()
      assert.equal(await e.page.locator('.phrase').count(), 0)
      await shot(e, 'history-list')
      await e.page.getByRole('button', { name: 'Details' }).first().click()
      await e.page.locator('.phrase .result').waitFor()
      assert.equal(await e.page.locator('.row-card').count(), 0, 'the list is gone')
      assert.equal(
        await e.page.locator('.detail-head').getByRole('button', { name: 'Delete' }).count(),
        1,
      )
      await e.page.getByRole('button', { name: '< History' }).click()
      await e.page.locator('.row-card').first().waitFor()
    } finally {
      await e.close()
    }
  })

  it('uses one spelling: practiced', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.locator('.row-card').first().waitFor()
      assert.doesNotMatch(await e.page.locator('main').innerText(), /ractised/)
    } finally {
      await e.close()
    }
  })
})

describe('empty states', () => {
  for (const [name, setup, title, button] of [
    ['history', 'history', 'Nothing saved yet.', 'Say a new sentence'],
    ['practice', 'practice', 'No sentences yet.', null],
  ]) {
    it(`${name} tells a new user the next step`, async () => {
      const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
      try {
        e.state.rows = []
        await e.go('/')
        if (setup === 'history')
          await e.page.getByRole('button', { name: 'History', exact: true }).click()
        await e.page.getByText(title).waitFor()
        await shot(e, `${name}-empty`)
        if (button) {
          await e.page.getByRole('button', { name: button }).click()
          await e.page.getByRole('heading', { name: 'Say a new sentence' }).waitFor()
        }
      } finally {
        await e.close()
      }
    })
  }

  it('review says nothing is due and offers a new sentence', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      for (const row of e.state.rows) {
        row.practice_again = false
        row.next_review_at = new Date(Date.now() + 5 * 86_400_000).toISOString()
      }
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByRole('button', { name: 'Review due in Today' }).click()
      await e.page.getByText('No sounds are due').waitFor()
      await shot(e, 'review-empty')
      assert.equal(await e.page.getByRole('button', { name: 'Practice a phrase' }).count(), 1)
    } finally {
      await e.close()
    }
  })
})
