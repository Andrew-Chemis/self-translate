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

const again = (e) => e.page.getByRole('button', { name: 'Again', exact: true })

describe('Review', () => {
  it('opens on Say it with Again and Got it docked inside the viewport', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      const gotIt = e.page.locator('.actionbar button', { hasText: 'Got it' })
      await gotIt.waitFor({ state: 'attached' })
      assert.equal(await gotIt.evaluate((n) => getComputedStyle(n).visibility), 'hidden')
      assert.equal(await e.page.getByText(/^Sentence \d+ of \d+/).count(), 1, 'one counter')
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
      // Scrolled to the end, the last controls clear the docked bar: the page keeps room under its content.
      await e.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
      await settle(e.page)
      const clear = await e.page.evaluate(() => {
        const top = Math.min(
          ...['.actionbar', '.dock', '.tabbar'].flatMap((q) => {
            const el = document.querySelector(q)
            return el && getComputedStyle(el).position === 'fixed'
              ? [el.getBoundingClientRect().top]
              : []
          }),
        )
        return [...document.querySelectorAll('button, a')]
          .filter(
            (b) =>
              getComputedStyle(b).visibility !== 'hidden' &&
              !b.closest('.actionbar, .dock, .tabbar, .skip-link'),
          )
          .map((b) => ({ name: b.textContent, bottom: b.getBoundingClientRect().bottom }))
          .filter((b) => b.bottom > top + 0.5)
      })
      assert.deepEqual(clear, [], 'nothing sits under a fixed bar at the end of the page')
      await shot(e, 'review-phrase-end')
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
      assert.equal(await again(e).getAttribute('aria-pressed'), 'true')
      await again(e).click()
      await e.page.getByText(/Last phrase: back in/).waitFor()
      assert.match(
        await e.page.evaluate(() => document.activeElement.innerText),
        /^Sentence 2 of \d+$/,
      )
    } finally {
      await e.close()
    }
  })

  it('lets a sentence be marked once the answer was seen, and keeps an earlier suggestion', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    const gotIt = () => e.page.getByRole('button', { name: 'Got it', exact: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      await e.page.getByRole('button', { name: 'See the answer' }).click()
      await gotIt().waitFor()
      assert.equal(await again(e).getAttribute('aria-pressed'), 'true')
      assert.equal(await e.page.getByText('Say it, then mark it.').count(), 0)
      await again(e).click()
      await e.page.getByText(/^Sentence 2 of/).waitFor()
      await e.page.getByRole('button', { name: 'Type it instead' }).click()
      e.state.checkResult = { back_translation: 'Yes.', verdict: 'correct', note: '' }
      await e.page.getByLabel(/Type your answer/).fill('xyz')
      await e.page.getByRole('button', { name: 'Check', exact: true }).click()
      await gotIt().waitFor()
      await e.page.getByRole('radio', { name: 'Learn' }).click()
      assert.equal(await gotIt().getAttribute('aria-pressed'), 'true')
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
  it('history tells a new user the next step', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      e.state.rows = []
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByText('Nothing saved yet.').waitFor()
      await shot(e, 'history-empty')
      await e.page.getByRole('button', { name: 'Say a new sentence' }).click()
      await e.page.getByRole('heading', { name: /Your own sentences/ }).waitFor()
    } finally {
      await e.close()
    }
  })

  it('speak shows a signed-in learner with nothing saved a one-line start, no illustration', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      e.state.rows = []
      await e.go('/')
      await e.page.getByText('Nothing saved yet. Say a sentence to start.').waitFor()
      assert.equal(await e.page.locator('.bub').count(), 0)
      await shot(e, 'speak-signed-in-empty')
    } finally {
      await e.close()
    }
  })

  it('today says nothing is due and offers a way to say a sentence', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      for (const row of e.state.rows) {
        row.practice_again = false
        row.next_review_at = new Date(Date.now() + 5 * 86_400_000).toISOString()
      }
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByRole('button', { name: 'Review due in Today' }).click()
      await e.page.getByText('Nothing is due yet.').waitFor()
      await shot(e, 'today-empty')
      assert.equal(await e.page.locator('.bub').count(), 0, 'no illustration')
      await e.page.getByRole('button', { name: 'Say a sentence' }).click()
      await e.page.locator('.practice .record').waitFor()
    } finally {
      await e.close()
    }
  })
})
