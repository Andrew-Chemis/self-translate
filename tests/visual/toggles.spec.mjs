import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { LANGUAGES } from '../../shared/languages.ts'
import { phraseResult } from '../fixtures/phrases.ts'
import { MOBILE, launch, makeEnv, openExample, settle } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const PUNCTUATION = /^[\p{P}\p{S}\s]+$/u

/** What the card must show for a result, written out here and not taken from the app. */
function expected(result, lang, script) {
  const tag = LANGUAGES[lang].bcp47
  if (!LANGUAGES[lang].hasReadings || script === 'kanji') return { lang: tag, text: result.natural }
  const word = (g) => (script === 'kana' ? g.reading || g.word : g.romaji || g.reading || g.word)
  let text = ''
  result.gloss.forEach((g, i) => {
    const w = word(g)
    const newChunk = i > 0 && result.gloss[i - 1].chunk !== g.chunk
    if (i > 0 && (script === 'romaji' || newChunk) && !PUNCTUATION.test(w)) text += ' '
    text += w
  })
  return { lang: script === 'romaji' ? 'ja-Latn' : tag, text }
}

/** The target sentence as shown, without furigana or screen-reader-only text. */
const shown = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.sentence.target')
    if (!el) return null
    const copy = el.cloneNode(true)
    for (const x of copy.querySelectorAll('rt, rp, .sr-only')) x.remove()
    return { lang: el.getAttribute('lang'), text: copy.textContent }
  })

const radio = (page, name) => page.getByRole('radio', { name, exact: true })

/**
 * One toggle at a time against a flow, after its result shows: the card must match the mock
 * result for the language and script, and the request count must change only when a language is
 * fetched for the first time. `open` returns the English and leaves the card on Learn.
 */
function matrix(name, { open, calls, extra }) {
  describe(name, { concurrency: 1 }, () => {
    let e
    let english
    const state = { lang: 'ja', script: 'kanji' }

    async function assertCard(why) {
      await settle(e.page)
      const want = expected(phraseResult(english, state.lang), state.lang, state.script)
      assert.deepEqual(await shown(e.page), want, why)
    }
    const pick = async (label) => {
      await radio(e.page, label).click()
      await settle(e.page)
    }
    const setLang = async (lang) => {
      await pick(LANGUAGES[lang].label)
      state.lang = lang
      await e.page.locator(`.sentence.target[lang^="${lang}"]`).waitFor()
    }
    const setScript = async (script) => {
      await pick({ kanji: 'Kanji', kana: 'Kana', romaji: 'Romaji' }[script])
      state.script = script
    }

    before(async () => {
      e = await makeEnv({ browser, ...MOBILE })
      english = await open(e)
    })
    after(async () => e.close())

    it('shows the result for the language it opened in', async () => {
      await assertCard('opened')
      assert.deepEqual(calls(e), ['ja'])
    })

    it('rewrites the sentence for each script, with no request', async () => {
      for (const script of ['kana', 'romaji', 'kanji', 'romaji']) {
        await setScript(script)
        await assertCard(`script ${script}`)
      }
      assert.deepEqual(calls(e), ['ja'])
    })

    it('leaves the sentence alone for speed and for Learn then Say it', async () => {
      await pick('Slow')
      await assertCard('slow')
      await pick('Normal')
      await assertCard('normal')
      await radio(e.page, 'Say it in Japanese').click()
      await e.page.waitForSelector('.sayit .record')
      assert.equal(await e.page.locator('.sentence.target').count(), 0, 'the answer is hidden')
      await radio(e.page, 'Learn').click()
      await e.page.locator('.sentence.target').waitFor()
      await assertCard('back on Learn')
      assert.deepEqual(calls(e), ['ja'])
    })

    it('fetches the other language once, offers no writing switch there, and keeps the script', async () => {
      await setLang('es')
      await assertCard('spanish')
      assert.equal(await radio(e.page, 'Kana').count(), 0, 'no writing switch for Spanish')
      assert.deepEqual(calls(e), ['ja', 'es'])
      await pick('Slow')
      await assertCard('spanish slow')
      await pick('Normal')
      await setLang('it')
      await assertCard('italian')
      assert.equal(await radio(e.page, 'Kana').count(), 0, 'no writing switch for Italian')
      assert.deepEqual(calls(e), ['ja', 'es', 'it'])
      await setLang('ja')
      assert.equal(state.script, 'romaji')
      await assertCard('japanese again, in the script chosen before')
      assert.deepEqual(calls(e), ['ja', 'es', 'it'], 'all languages are cached')
      await setScript('kana')
      await setLang('es')
      await setLang('it')
      await setLang('ja')
      await assertCard('kana survives a round trip')
      assert.deepEqual(calls(e), ['ja', 'es', 'it'])
      extra?.(e)
    })
  })
}

describe('arrow keys on a switch', () => {
  it('move focus without a request; Enter then makes one', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.practice textarea').fill('A window seat, please.')
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.waitForSelector('.phrase .result')
      await radio(e.page, LANGUAGES.ja.label).focus()
      await e.page.keyboard.press('ArrowRight')
      const focused = () => e.page.evaluate(() => document.activeElement.textContent)
      assert.equal(await focused(), 'Español')
      await e.page.waitForTimeout(300)
      assert.deepEqual(e.state.phrasesCalls, ['ja'])
      await e.page.keyboard.press('Enter')
      await e.page.locator('.sentence.target[lang^="es"]').waitFor()
      assert.deepEqual(e.state.phrasesCalls, ['ja', 'es'])
    } finally {
      await e.close()
    }
  })
})

describe('toggle matrix', { concurrency: true }, () => {
  matrix('toggles on an open example', {
    open: async (e) => {
      await openExample(e)
      return e.page.locator('.phrase-english').innerText()
    },
    calls: (e) => e.state.exampleCalls,
  })

  matrix('toggles on your own sentence', {
    open: async (e) => {
      await e.go('/')
      await e.page.locator('.practice .record').waitFor()
      await e.page.locator('textarea').fill('A window seat, please.')
      await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await e.page.waitForSelector('.phrase .result')
      await settle(e.page)
      return 'A window seat, please.'
    },
    calls: (e) => e.state.phrasesCalls,
  })

  matrix('toggles after Say it is graded', {
    open: async (e) => {
      await openExample(e)
      const english = await e.page.locator('.phrase-english').innerText()
      await radio(e.page, 'Say it in Japanese').click()
      await e.page.waitForSelector('.sayit .record')
      e.state.ws.final = phraseResult(english, 'ja').natural
      e.state.ws.partial = e.state.ws.final.slice(0, 3)
      e.state.checkResult = { back_translation: english, verdict: 'correct', note: '' }
      await e.page.locator('.sayit .record').click()
      await e.page.getByText('Listening ·').waitFor()
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page.locator('.grade:not(:empty)').waitFor({ timeout: 8000 })
      assert.equal(e.state.checkCalls, 1)
      await radio(e.page, 'Learn').click()
      await e.page.locator('.sentence.target').waitFor()
      return english
    },
    calls: (e) => e.state.exampleCalls,
    extra: (e) => assert.equal(e.state.checkCalls, 1, 'no toggle grades again'),
  })
})
