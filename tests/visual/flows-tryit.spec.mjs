import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  launch,
  DESKTOP,
  MOBILE,
  cls,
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
      assert.match(await e.page.locator('.caveat').innerText(), /not saved without an account/)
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

  it('goes home from the title link, from an open example', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      const home = e.page.getByRole('link', { name: 'Self-translate' })
      assert.ok((await home.boundingBox()).height >= 44, 'the title link is a 44 px target')
      await home.click()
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
      await e.page.waitForFunction(() => document.querySelector('textarea').value.length > 0)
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

  it('translates the same sentence again when the language switches, and keeps each result', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
      await e.page.locator('textarea').fill('A window seat, please.')
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.locator('.sentence.target[lang^="ja"]').waitFor()
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
      const japanese = await e.page.locator('.sentence.target').innerText()

      e.state.phrasesDelay = 600
      await e.page.getByRole('radio', { name: 'Spanish' }).click()
      await e.page.locator('.skeleton').waitFor()
      await e.page.locator('.sentence.target[lang^="es"]').waitFor()
      assert.deepEqual(e.state.phrasesCalls, ['ja', 'es'])
      assert.equal(await e.page.locator('.sentence.target[lang^="ja"]').count(), 0)
      assert.notEqual(await e.page.locator('.sentence.target').innerText(), japanese)

      await e.page.getByRole('radio', { name: 'Japanese' }).click()
      await e.page.locator('.sentence.target[lang^="ja"]').waitFor()
      assert.equal(await e.page.locator('.sentence.target').innerText(), japanese)
      assert.deepEqual(e.state.phrasesCalls, ['ja', 'es'], 'switching back makes no new call')

      await e.page.getByRole('radio', { name: 'Italian' }).click()
      await e.page.locator('.sentence.target[lang^="it"]').waitFor()
      assert.deepEqual(e.state.phrasesCalls, ['ja', 'es', 'it'])
    } finally {
      await e.close()
    }
  })

  it('does not translate an edited sentence on a language switch', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
      await e.page.locator('textarea').fill('A window seat, please.')
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.locator('.sentence.target[lang^="ja"]').waitFor()
      await e.page.getByRole('button', { name: '< New sentence' }).click()
      await e.page.locator('textarea').fill('A window seat, please. Thanks.')
      await e.page.getByRole('radio', { name: 'Spanish' }).click()
      const translate = e.page.getByRole('button', { name: 'Translate to Spanish' })
      await translate.waitFor()
      assert.equal(await translate.isEnabled(), true)
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
      assert.equal(await e.page.locator('.sentence.target').count(), 0)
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
      const yourTurn = await e.rect('.attempt h2')
      assert.ok(yourTurn.y < 800, 'Your turn is above the fold too')
      assert.ok((await cls(e.page)) < 0.01)
    } finally {
      await e.close()
    }
  })
})
