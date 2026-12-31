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

describe('Speak', () => {
  it('puts the record button, the typed field and three sample rows on the first screen', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.example-target:not(:empty)').first().waitFor()
      await shot(e, 'speak-landing')
      assert.equal(await e.page.locator('.example-btn').count(), 3)
      assert.equal(await e.page.locator('.record').count(), 1)
      assert.equal(await e.page.getByRole('button', { name: 'Say your own sentence' }).count(), 0)
      assert.equal(await e.page.locator('.worked, .pair, .loop-line, .caveat').count(), 0)
      assert.deepEqual(await wrappedButtons(e.page), [])
      const row = await e.rect('.example-btn')
      const label = await e.rect('.example-btn span')
      assert.ok(row.w >= 300 && row.h >= 44, 'the whole row is the tap target')
      assert.ok(label.x >= row.x)
      const tabBar = (await e.rect('.tabbar')).y
      for (let i = 0; i < 3; i++) {
        const r = await e.rect('.example-btn', i)
        assert.ok(r.y + r.h <= tabBar, `sample row ${i} ends above the tab bar`)
      }
      const shuffle = await e.rect('button.btn.small')
      assert.ok(shuffle.y >= tabBar, 'Shuffle is below the first screen')
      assert.match(
        await e.page.locator('.practice .status-line').innerText(),
        /No account\. Up to 15 seconds/,
      )
      assert.deepEqual(await e.page.locator('.tabbar .nav').allInnerTexts(), [
        'Speak',
        'Today',
        'Sign in',
      ])
    } finally {
      await e.close()
    }
  })

  it('lays the first screen out as in the approved mockup, from the hero down', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      const top = (sel, i = 0) => e.rect(sel, i).then((r) => [r.y, r.h])
      const hero = await e.rect('h2.hero')
      // The mockup has a two-line hero ending at y 136; a wider font that wraps it again shifts the rest.
      const shift = hero.y + hero.h - 136
      const at = async (sel, y, h, i = 0) =>
        assert.deepEqual(await top(sel, i), [y + shift, h], `${sel} ${i}`)
      await at('.speak-line', 144, 24)
      await at('.practice .record', 184, 64)
      await at('.practice .status-line', 252, 24)
      await at('textarea', 308, 72)
      await at('.translate', 400, 48)
      await at('.plain-label', 472, 20)
      await at('.samples .levels', 500, 46)
    } finally {
      await e.close()
    }
  })

  it('shows the target text under each sample, and keeps the rows still when it arrives', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      const rowBefore = await e.rect('.example-btn')
      await e.page.locator('.example-target:not(:empty)').first().waitFor()
      assert.deepEqual(await e.rect('.example-btn'), rowBefore)
      assert.equal(await e.page.locator('.example-target:not(:empty)').count(), 3)
      assert.deepEqual(e.state.previewCalls, ['ja'])
    } finally {
      await e.close()
    }
  })

  it('keeps the rows and their height when the previews fail', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.previewsError = true
      await e.go('/')
      await e.page.locator('.example-btn').first().waitFor()
      assert.equal(await e.page.locator('.example-target:not(:empty)').count(), 0)
      const row = await e.rect('.example-btn')
      assert.ok(row.h >= 56)
    } finally {
      await e.close()
    }
  })

  it('goes back to the list from an open example', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await e.page.getByRole('button', { name: 'New sentence' }).click()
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
      await e.page.getByRole('button', { name: 'New sentence' }).click()
      e.state.exampleError = [
        429,
        "Today's free examples are used up. Create an account to keep going.",
        'cap_example',
      ]
      await e.page.locator('.example-btn').nth(1).click()
      await e.page.getByRole('alert').waitFor()
      await shot(e, 'example-error')
      assert.equal(await e.page.locator('.skeleton').count(), 0)
      assert.equal(
        await e.page.getByRole('button', { name: 'Try again' }).count(),
        0,
        'a cap is not cleared by trying again',
      )
      assert.equal(await e.page.getByRole('button', { name: 'Sign up' }).count(), 1)
    } finally {
      await e.close()
    }
  })

  it('says your own sentence: listening, then a translated card that replaces the composer', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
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
      await e.page.getByRole('button', { name: 'New sentence' }).click()
      await e.page.locator('.practice .record').waitFor()
    } finally {
      await e.close()
    }
  })

  it('translates the same sentence again when the language switches, and keeps each result', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.practice .record').waitFor()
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
      await e.page.locator('.practice .record').waitFor()
      await e.page.locator('textarea').fill('A window seat, please.')
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.locator('.sentence.target[lang^="ja"]').waitFor()
      await e.page.getByRole('button', { name: 'New sentence' }).click()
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
      await e.page.locator('.practice .record').waitFor()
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

describe('Leaving Speak and coming back', () => {
  const tab = (e, name) => e.page.getByRole('button', { name, exact: true }).click()
  const field = (e) => e.page.locator('.practice textarea')
  const ENGLISH = 'A window seat, please.'

  it('keeps unsent text, then the open translation, without a second request', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await field(e).fill(ENGLISH)
      await tab(e, 'Today')
      await e.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      await tab(e, 'Speak')
      assert.equal(await field(e).inputValue(), ENGLISH)
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.waitForSelector('.phrase .result')
      await tab(e, 'Today')
      await e.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      await tab(e, 'Speak')
      await e.page.waitForSelector('.phrase .result')
      assert.equal(await e.page.locator('.phrase-english').innerText(), ENGLISH)
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
      await e.page.locator('.top h1').getByText('Self-translate').click()
      assert.equal(await field(e).inputValue(), '', 'the name starts over')
    } finally {
      await e.close()
    }
  })

  it('keeps a translation that arrives while another tab is open', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await field(e).fill(ENGLISH)
      e.state.phrasesDelay = 600
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await tab(e, 'Today')
      await e.page.waitForTimeout(1000)
      await tab(e, 'Speak')
      await e.page.waitForSelector('.phrase .result')
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
    } finally {
      await e.close()
    }
  })

  it('forgets the sentence when the account changes', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await tab(e, 'Speak')
      await field(e).fill(ENGLISH)
      await tab(e, 'Account')
      await tab(e, 'Sign out')
      await field(e).waitFor()
      assert.equal(await field(e).inputValue(), '')
    } finally {
      await e.close()
    }
  })

  it('translates with Enter and adds a line with Shift+Enter', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await field(e).fill(ENGLISH)
      await field(e).press('Shift+Enter')
      assert.match(await field(e).inputValue(), /\n/)
      await field(e).press('Enter')
      await e.page.waitForSelector('.phrase .result')
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
    } finally {
      await e.close()
    }
  })
})

describe('Empty states lead to Speak', () => {
  it('Today with nothing due offers Say a sentence in the place of the session button', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      const say = e.page.getByRole('button', { name: 'Say a sentence' })
      await say.waitFor()
      assert.equal(await e.page.getByRole('button', { name: "Start today's session" }).count(), 0)
      assert.equal(await e.page.locator('.today-plan').count(), 1, 'the status line is mounted')
      await say.click()
      await e.page.locator('.practice .record').waitFor()
      assert.equal(await e.page.locator('.example-btn').count(), 3)
    } finally {
      await e.close()
    }
  })

  it('History with nothing saved offers a new sentence, which opens Speak', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      e.state.rows = []
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.getByText('Nothing saved yet.').waitFor()
      await e.page.getByRole('button', { name: 'Say a new sentence' }).click()
      await e.page.locator('.practice .record').waitFor()
    } finally {
      await e.close()
    }
  })
})

describe('Phrase meanings and playback', () => {
  it('shows the literal order, the meaning of a tapped word and the word that sounds during playback', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      assert.match(await e.page.locator('.literal').innerText(), /^Word for word: \S/)
      const line = e.page.locator('.word-meaning')
      const bar = await e.rect('.playbar')
      assert.equal(await line.innerText(), 'Tap a word for its meaning.')
      await e.page.locator('.sentence-word').nth(2).click()
      await e.page.waitForFunction(
        () => document.querySelector('.word-meaning strong')?.textContent === '猫',
      )
      assert.match(await line.innerText(), /cats?/)
      assert.deepEqual(await e.rect('.playbar'), bar, 'a tapped word moves nothing')
      await shot(e, 'example-meaning')
      await e.page.getByRole('radio', { name: 'Slow' }).click()
      await e.page.locator('.sentence-word.now').first().waitFor({ timeout: 8000 })
      await shot(e, 'example-highlight')
    } finally {
      await e.close()
    }
  })
})
