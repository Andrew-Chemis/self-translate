// The landing page: what a first visit shows, that every way in opens a phrase, and that it stays away afterwards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { ROOT } from '../../scripts/lib/repo.mjs'
import { BASE } from './mocks.mjs'
import { DESKTOP, MOBILE, cls, launch, makeEnv, same, settle, shot } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

async function onLanding(opts, run, path = '/') {
  const e = await makeEnv({ browser, ...MOBILE, scheme: 'light', firstVisit: true, ...opts })
  try {
    await e.go(path)
    await e.page.waitForFunction(() => !document.querySelector('.prerender'))
    await settle(e.page)
    await run(e, e.page)
  } finally {
    await e.close()
  }
}
const height = (page) => page.evaluate(() => innerHeight)
const bottomOf = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => el.getBoundingClientRect().bottom)

describe('landing page', () => {
  for (const [name, opts] of [
    ['phone', {}],
    ['desktop', DESKTOP],
    ['narrow', { w: 320, h: 640 }],
  ])
    it(`${name}: nothing scrolls sideways or shifts, and there is no tab bar`, () =>
      onLanding(opts, async (e, page) => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), opts.w ?? 390)
        assert.equal(await cls(page), 0)
        assert.equal(await page.locator('.tabbar').count(), 0)
        assert.equal(await page.locator('h1').count(), 1)
        await shot(e, `landing-${name}`)
      }))

  it('keeps both ways in on the first phone screen, side by side', () =>
    onLanding({}, async (e, page) => {
      const [speak, translate] = [await e.rect('.record'), await e.rect('.translate')]
      assert.equal(speak.y, translate.y)
      assert.equal(speak.h, translate.h)
      assert.ok((await bottomOf(page, '.record')) < (await height(page)))
    }))

  it('Translate with nothing typed leads to the field; a typed sentence opens the phrase and the app', () =>
    onLanding({}, async (e, page) => {
      const translate = page.getByRole('button', { name: 'Translate to Japanese' })
      await translate.click()
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'own-sentence')
      assert.equal(e.state.phrasesCalls.length, 0)
      await page.keyboard.type('Thank you very much.')
      await translate.click()
      await page.waitForSelector('.phrase .result .playbar')
      assert.equal(await page.locator('.landing').count(), 0)
      assert.equal(await page.locator('.tabbar').count(), 1)
      await page.getByRole('button', { name: 'New sentence' }).click()
      await page.waitForSelector('.practice')
      assert.equal(await page.locator('.landing').count(), 0)
    }))

  it('Speak records into the field and stays on the page until the sentence is translated', () =>
    onLanding({}, async (e, page) => {
      await page.locator('.record').click()
      await page.getByText('Listening ·').waitFor()
      await page.getByRole('button', { name: 'Stop recording' }).click()
      await page.waitForFunction(
        (text) => document.querySelector('textarea').value === text,
        e.state.ws.final,
      )
      assert.equal(await page.locator('.landing').count(), 1)
    }))

  it('a returning visitor gets the app, and never sees the landing page in passing', () =>
    onLanding({}, async (e, page) => {
      await page.locator('.example-btn').first().click()
      await page.waitForSelector('.phrase .result .playbar')
      await page.goto(page.url(), { waitUntil: 'commit' })
      await page.waitForFunction(() =>
        document.documentElement.classList.contains('skip-prerender'),
      )
      await page.waitForSelector('.tabbar')
      assert.equal(await page.locator('.landing').count(), 0)
    }))

  it('the demo builds up step by step, moves nothing, and stops on a tap', () =>
    onLanding({}, async (e, page) => {
      const boxes = async () => [
        await e.rect('.demo-play button'),
        await e.rect('.stair'),
        await e.rect('.band'),
      ]
      const idle = await boxes()
      await page.getByRole('button', { name: 'Hear it build up' }).click()
      await page.getByText('Step 1 of 4').waitFor()
      assert.ok(same(await boxes(), idle))
      assert.equal(await page.locator('.stair li.rest').count(), 3)
      await page.getByText('Step 2 of 4').waitFor()
      assert.ok(same(await boxes(), idle))
      await page.getByRole('button', { name: 'Stop' }).click()
      await page.getByText('Each step plays').waitFor()
      assert.equal(await page.locator('.stair li.rest').count(), 0)
    }))

  it('a word plays and lights up, then clears', () =>
    onLanding({}, async (e, page) => {
      await page.locator('.pieces button').nth(1).click()
      await page.waitForSelector('.pieces .sounding')
      await page.waitForFunction(() => !document.querySelector('.pieces .sounding'))
      assert.equal(
        await page.locator('.demo [role=status]').innerText(),
        'Each step plays, then waits for you to repeat it.',
      )
    }))

  it('a sample opened before the sign-in service answers stays open once it has', async () => {
    const e = await makeEnv({ browser, ...MOBILE, firstVisit: true })
    try {
      let release = () => {}
      const held = new Promise((resolve) => (release = resolve))
      await e.page.route('**/api/config', async (route) => {
        await held
        await route.fallback()
      })
      await e.go('/')
      await e.page.locator('.example-btn').first().click()
      await e.page.waitForSelector('.phrase .result .playbar')
      const answered = e.page.waitForResponse('**/bk/auth/**')
      release()
      await answered
      await settle(e.page)
      assert.equal(await e.page.locator('.phrase .result .playbar').count(), 1)
    } finally {
      await e.close()
    }
  })

  it('a link can name the language', () =>
    onLanding(
      {},
      async (e, page) => {
        assert.match(await page.locator('h1').innerText(), /in\s+Spanish\.$/)
        assert.match(await page.locator('.stair').innerText(), /en el tren/)
      },
      '/?lang=es',
    ))

  it('the served HTML holds the whole page, and matches what the app draws over it', async () => {
    const html = readFileSync(`${ROOT}dist/index.html`, 'utf8')
    assert.match(html, /<h1>Learn to say your own sentences in (<!-- -->)?Japanese/)
    await onLanding({}, async (e, page) => {
      const served = await page.evaluate((source) => {
        const doc = new DOMParser().parseFromString(source, 'text/html')
        return doc.querySelector('.prerender main').textContent
      }, html)
      const drawn = await page.evaluate(() => {
        const main = document.querySelector('main').cloneNode(true)
        for (const el of main.querySelectorAll('.example-target')) el.textContent = ''
        return main.textContent
      })
      assert.equal(served, drawn)
    })
  })

  it('a visitor whose switch was left on the target language still gets the first sentence', () =>
    onLanding({}, async (e, page) => {
      await page.evaluate(() => localStorage.setItem('self-translate.direction', 'target'))
      await page.reload()
      await page.waitForFunction(() => !document.querySelector('.prerender'))
      await page.locator('#own-sentence').fill('Thank you very much.')
      await page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await page.waitForSelector('.phrase .result .playbar')
      assert.equal(e.state.phrasesCalls.length, 1)
    }))

  it('keeps what was typed before the app loaded, and the cursor with it', async () => {
    const e = await makeEnv({ browser, ...MOBILE, firstVisit: true })
    try {
      let release = () => {}
      const held = new Promise((resolve) => (release = resolve))
      await e.page.route('**/assets/index-*.js', async (route) => {
        await held
        await route.fallback()
      })
      await e.page.goto(BASE, { waitUntil: 'commit' })
      await e.page.locator('.prerender #own-sentence').click()
      await e.page.keyboard.type('My own sentence')
      release()
      await e.page.waitForFunction(() => !document.querySelector('.prerender'))
      await e.page.waitForFunction(() => document.activeElement?.id === 'own-sentence')
      assert.equal(await e.page.locator('#own-sentence').inputValue(), 'My own sentence')
    } finally {
      await e.close()
    }
  })

  it('the demo cannot play into an open microphone', () =>
    onLanding({}, async (e, page) => {
      await page.locator('.record').click()
      await page.getByText('Listening ·').waitFor()
      assert.ok(await page.locator('.demo-play button').isDisabled())
      assert.ok(await page.locator('.pieces button').first().isDisabled())
      await page.getByRole('button', { name: 'Stop recording' }).click()
      await page.waitForFunction(() => !document.querySelector('.demo-play button').disabled)
    }))

  it('gives back what was typed when a recording hears nothing', () =>
    onLanding({}, async (e, page) => {
      e.state.ws.mode = 'silent'
      await page.locator('#own-sentence').fill('My own sentence')
      await page.locator('.record').click()
      await page.getByText('Listening ·').waitFor()
      await page.getByRole('button', { name: 'Stop recording' }).click()
      await page.waitForSelector('[role=alert]')
      assert.equal(await page.locator('#own-sentence').inputValue(), 'My own sentence')
    }))

  it('a password reset link opens the form in a new browser, then the sign-in page', () =>
    onLanding(
      {},
      async (e, page) => {
        await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
        assert.equal(await page.locator('.landing').count(), 0)
        assert.match(
          await page.evaluate(() => document.documentElement.className),
          /skip-prerender/,
        )
        await page.locator('input[type=password]').first().fill('a-long-new-password')
        await page.locator('button[type=submit]').click()
        await page.getByRole('button', { name: 'Go to sign in' }).click()
        await page.locator('input[type=email]').waitFor()
        assert.equal(new URL(page.url()).search, '')
      },
      '/?reset=1&token=abc',
    ))
})
