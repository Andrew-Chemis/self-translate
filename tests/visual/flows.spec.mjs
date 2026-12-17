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
  shot,
  wrappedButtons,
} from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

describe('Try it', () => {
  it('lists examples as whole-row buttons with one way to say your own', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await shot(e, 'examples-list')
      assert.equal(await e.page.locator('.example-btn').count(), 3)
      assert.equal(await e.page.getByRole('button', { name: 'Say your own sentence' }).count(), 1)
      assert.equal(await e.page.locator('.record').count(), 0)
      assert.deepEqual(await wrappedButtons(e.page), [])
      const row = await e.rect('.example-btn')
      const label = await e.rect('.example-btn span')
      assert.ok(row.w >= 300 && row.h >= 44, 'the whole row is the tap target')
      assert.ok(label.x >= row.x)
      assert.match(
        await e.page.locator('.card p.muted').first().innerText(),
        /not saved without an account/,
      )
    } finally {
      await e.close()
    }
  })

  it('goes back to the list from an open example', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await e.page.getByRole('button', { name: '< Examples' }).click()
      await e.page.locator('.examples').waitFor()
    } finally {
      await e.close()
    }
  })

  it('reserves the card height while an example loads and shows no skeleton after a failure', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      e.state.exampleDelay = 1500
      await e.page.locator('.example-btn').first().click()
      await e.page.locator('.skeleton').waitFor()
      const reserved = await e.rect('.skeleton')
      assert.ok(reserved.h >= 400, `skeleton holds ${reserved.h}px`)
      await e.page.waitForSelector('.phrase .result')
      e.state.exampleDelay = 0
      await e.page.getByRole('button', { name: '< Examples' }).click()
      e.state.exampleError = [
        429,
        "Today's free examples are used up. Create an account to keep going.",
        'cap_example',
      ]
      await e.page.locator('.example-btn').nth(1).click()
      await e.page.getByRole('alert').waitFor()
      await shot(e, 'example-error')
      assert.equal(await e.page.locator('.skeleton').count(), 0)
      assert.equal(await e.page.getByRole('button', { name: 'Try again' }).count(), 1)
    } finally {
      await e.close()
    }
  })

  it('says your own sentence: listening, then a translated card that replaces the composer', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
      await e.page.locator('.practice .record').waitFor()
      const idle = await e.rect('.practice .record')
      await shot(e, 'say-own-idle')
      await e.page.locator('.practice .record').click()
      await e.page.getByText('Listening ·').waitFor()
      await e.page.waitForTimeout(800)
      await shot(e, 'say-own-listening')
      assert.deepEqual(await e.rect('.practice .record'), idle, 'the round button does not move')
      assert.equal(await e.page.getByText('Listening ·').count(), 1)
      assert.ok(
        (await e.page.locator('textarea').inputValue()).length > 0,
        'the partial is in the box',
      )
      assert.ok((await recordCount(e.page)) <= 1)
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page.waitForFunction(() =>
        document.querySelector('textarea').value.endsWith('window.'),
      )
      await e.page.getByRole('button', { name: /Translate to/ }).click()
      await e.page.waitForSelector('.phrase .result')
      assert.equal(await e.page.locator('.practice').count(), 0, 'the composer is replaced')
      assert.ok((await recordCount(e.page)) <= 1)
      assert.equal(await e.page.getByRole('radio', { name: 'Say it in Japanese' }).count(), 1)
      await e.page.getByRole('button', { name: '< New sentence' }).click()
      await e.page.locator('.practice .record').waitFor()
    } finally {
      await e.close()
    }
  })

  it('shows a friendly message with a retry for a failed recording, not provider text', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
      e.state.ws.mode = 'exception'
      await e.page.locator('.practice .record').click()
      await e.page.getByRole('alert').waitFor({ timeout: 12000 })
      const text = await e.page.getByRole('alert').innerText()
      assert.match(text, /No sound came through/)
      assert.doesNotMatch(text, /Transcription error|BadRequest/)
    } finally {
      await e.close()
    }
  })
})

describe('desktop', () => {
  it('puts the phrase controls above the fold and uses two columns', async () => {
    const e = await makeEnv({ browser, ...DESKTOP })
    try {
      await openExample(e)
      await shot(e, 'desktop-card')
      const play = await e.rect('.playbar')
      const side = await e.rect('.result-side')
      const main = await e.rect('.result-main')
      assert.ok(play.y + play.h <= 800)
      assert.ok(side.x > main.x + main.w - 1, 'the chunks sit to the right')
      const yourTurn = await e.rect('.attempt h3')
      assert.ok(yourTurn.y < 800, 'Your turn is above the fold too')
      assert.ok((await cls(e.page)) < 0.01)
    } finally {
      await e.close()
    }
  })
})

describe('Review', () => {
  it('opens on Say it with Again and Got it docked inside the viewport', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: /Review \d+ due/ }).click()
      await e.page.getByRole('button', { name: 'Got it' }).waitFor()
      await e.page.locator('.phrase .sayit').waitFor()
      await e.page.waitForTimeout(400)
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
      await e.page.getByRole('button', { name: /Review \d+ due/ }).click()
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

describe('Costs', () => {
  it('has a header row on both tables and a bold total', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.locator('table.costs').first().waitFor()
      assert.equal(await e.page.locator('table.costs thead').count(), 2)
      const weight = await e.page
        .locator('tr.total th')
        .evaluate((el) => getComputedStyle(el).fontWeight)
      assert.ok(Number(weight) >= 600)
      await shot(e, 'costs')
    } finally {
      await e.close()
    }
  })
})

describe('Boot and offline', () => {
  it('shows a friendly boot error with a Retry that recovers', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.configError = true
      await e.go('/')
      const alert = e.page.getByRole('alert')
      await alert.waitFor()
      assert.match(
        await alert.innerText(),
        /Could not reach Self-translate\. Check your connection and reload\./,
      )
      assert.doesNotMatch(await e.page.locator('body').innerText(), /Failed to fetch/)
      await shot(e, 'boot-error')
      e.state.configError = false
      await e.page.getByRole('button', { name: 'Retry' }).click()
      await e.page.locator('.examples').waitFor()
    } finally {
      await e.close()
    }
  })

  it('shows an offline banner', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.ctx.setOffline(true)
      await e.page.getByText('You are offline').waitFor()
      await e.ctx.setOffline(false)
      await e.page.getByText('You are offline').waitFor({ state: 'detached' })
    } finally {
      await e.close()
    }
  })
})

describe('Sign up copy', () => {
  it('invites a free account to save and practice again', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await e.page.getByRole('button', { name: /Create an account/ }).click()
      await e.page
        .getByText('Create a free account to save your sentences and practice them again.')
        .waitFor()
    } finally {
      await e.close()
    }
  })
})
