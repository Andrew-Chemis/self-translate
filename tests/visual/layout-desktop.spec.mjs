import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { DESKTOP, launch, makeEnv, seedDue, settle, shot } from './helpers.mjs'
import { layoutStability } from './stability.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

layoutStability('1280x800', DESKTOP, () => browser)

describe('desktop widths', { concurrency: true }, () => {
  const button = (e, name) => e.page.getByRole('button', { name, exact: true })

  /** Sideways scroll, and buttons too wide for their label; a sample row holds a sentence. */
  async function fits(e, where) {
    await settle(e.page)
    const found = await e.page.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      wide: [...document.querySelectorAll('button:not(.example-btn)')]
        .filter((b) => b.getBoundingClientRect().width > 400)
        .map((b) => b.textContent),
    }))
    assert.deepEqual(found, { over: 0, wide: [] }, where)
  }

  for (const w of [900, 1024, 1280, 1920]) {
    it(`fits its controls to their labels at ${w} px`, async () => {
      const e = await makeEnv({ browser, ...DESKTOP, w })
      try {
        await e.go('/')
        await fits(e, 'speak')
        if (w === 1280) await shot(e, 'desktop-speak')
        await e.page.locator('.practice textarea').fill('Where is the bathroom?')
        await button(e, 'Translate to Japanese').click()
        await e.page.waitForSelector('.phrase .result')
        await fits(e, 'learn')
        await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
        await fits(e, 'say it')
        await button(e, 'Type it instead').click()
        e.state.checkResult = { back_translation: 'Station?', verdict: 'off', note: 'A tip.' }
        await e.page.getByLabel('Type your answer in Japanese').fill('駅はどこですか')
        await button(e, 'Check').click()
        await e.page.locator('.grade:not(:empty)').waitFor()
        await fits(e, 'checked')
        if (w === 1280) {
          await shot(e, 'desktop-checked')
          for (const q of ['.sayit textarea', '.grade']) {
            const r = await e.rect(q)
            const top = r.y
            assert.ok(top >= 0 && top + r.h <= 800, `${q} is in view after a check`)
          }
        }
        await seedDue(e.page, { started: true })
        await button(e, 'Today').click()
        await button(e, "Start today's session").waitFor()
        await fits(e, 'today')
        await button(e, "Start today's session").click()
        await fits(e, 'session')
        await button(e, 'Sign in').click()
        await e.page.getByLabel('Email').waitFor()
        await fits(e, 'sign in')
      } finally {
        await e.close()
      }
    })
  }

  it('moves keyboard focus in the order the columns are read', async () => {
    const e = await makeEnv({ browser, ...DESKTOP })
    try {
      await e.go('/')
      await e.page.locator('.practice textarea').fill('Where is the bathroom?')
      await e.page.locator('.practice textarea').focus()
      const seen = []
      for (let i = 0; i < 3; i++) {
        await e.page.keyboard.press('Tab')
        seen.push(
          await e.page.evaluate(() =>
            document.activeElement.closest('.samples')
              ? 'samples'
              : document.activeElement.innerText,
          ),
        )
      }
      assert.deepEqual(seen, ['Speak', 'Translate to Japanese', 'samples'])
    } finally {
      await e.close()
    }
  })
})
