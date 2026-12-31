// Speak from the target language: the direction switch, the confirm screen, Yes, No with the
// comparison, the typed path with no microphone and no account, and what cannot be made out.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MEANT_ENGLISH, meaningFixture, meantResult } from '../fixtures/spoken.ts'
import {
  LEARN_KEY,
  MOBILE,
  launch,
  makeEnv,
  openCompare,
  openConfirm,
  openTarget,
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

/** The visitor's stored progress: the deck keys, and the parts missed by the last attempt. */
const stored = (e) =>
  e.page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    return data && { deck: data.deck.map((p) => p.key), attempt: data.attempts.at(-1) }
  }, LEARN_KEY)

const attemptSaved = (e) =>
  e.page.waitForFunction((key) => localStorage.getItem(key)?.includes('"attempts":[{'), LEARN_KEY)

/** Both answers are one row of equal boxes, clear of the tab bar. */
async function equalAnswers(e) {
  const yes = await e.rect('.answers .btn', 0)
  const no = await e.rect('.answers .btn', 1)
  assert.deepEqual([no.y, no.w, no.h], [yes.y, yes.w, yes.h])
  assert.ok(yes.h >= 44 && yes.y + yes.h <= (await e.rect('.tabbar')).y)
}

/** The Play button of the comparison is on screen, clear of the record bar. */
async function playInView(e) {
  const play = e.page.locator('.compare').getByRole('button', { name: 'Play it' })
  const box = await play.boundingBox()
  const dock = await e.page.locator('.dock').boundingBox()
  assert.ok(box.y >= 0 && box.y + box.height <= dock.y, `Play it at ${box.y}, dock at ${dock.y}`)
}

/** A meaning answer whose natural way to say it is not what was said. */
function corrected(lang) {
  const { natural, literal, gloss } = meantResult(lang)
  return { ...meaningFixture(lang), corrected: { natural, literal, gloss } }
}

describe('the direction switch', () => {
  it('swaps the Speak screen, stays put, hides the samples and is remembered', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.example-target:not(:empty)').first().waitFor()
      const box = await e.rect('.direction')
      const half = await e.rect('.direction .seg', 1)
      await e.page.getByRole('radio', { name: 'Try it in Japanese' }).click()
      await e.page.getByRole('button', { name: 'Speak Japanese' }).waitFor()
      await shot(e, 'target-speak-idle')
      assert.deepEqual(await e.rect('.direction'), box)
      assert.deepEqual(await e.rect('.direction .seg', 1), half)
      assert.equal(await e.page.locator('.example-btn').count(), 0)
      assert.equal(
        await e.page.getByRole('button', { name: 'Show the meaning' }).isDisabled(),
        true,
      )
      assert.deepEqual(await wrappedButtons(e.page), [])
      for (const nth of [1, 2, 0]) {
        await e.page.locator('.lang-toggle [role=radio]').nth(nth).click()
        assert.deepEqual(await wrappedButtons(e.page), [], `language ${nth}`)
        assert.equal((await e.rect('.direction')).h, box.h, `language ${nth}`)
      }
      await e.go('/')
      await e.page.getByRole('button', { name: 'Speak Japanese' }).waitFor()
      await e.page
        .getByRole('radio', { name: 'Italiano' })
        .or(e.page.getByRole('radio', { name: 'Italian', exact: true }))
        .click()
      await e.page.getByRole('button', { name: 'Speak Italian' }).waitFor()
      assert.equal(
        await e.page.locator('.practice textarea').getAttribute('placeholder'),
        'Or type it in Italian',
      )
      await e.page.getByRole('radio', { name: 'Say it in English' }).click()
      await e.page.getByRole('button', { name: 'Translate to Italian' }).waitFor()
    } finally {
      await e.close()
    }
  })
})

describe('speaking the target language', () => {
  it('shows what was heard and what it means, and Yes keeps it as a phrase', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openTarget(e)
      e.state.ws.partial = '水を'
      e.state.ws.final = '水をください'
      const idle = await e.rect('.practice .record')
      await e.page.getByRole('button', { name: 'Speak Japanese' }).click()
      await e.page.getByText('Listening ·').waitFor()
      assert.deepEqual(await e.rect('.practice .record'), idle)
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page.getByText('Is that what you meant to say?').waitFor()
      await shot(e, 'target-confirm')
      assert.deepEqual(e.state.heardCalls, [{ heard: '水をください', targetLang: 'ja' }])
      assert.equal(await e.page.getByText('Heard as', { exact: true }).count(), 1)
      assert.equal(await e.page.getByRole('button', { name: 'Try again' }).count(), 1)
      const retake = await e.rect('.heard-top .btn')
      const writing = await e.rect('.heard-top [role=radio]')
      assert.ok(retake.h >= 44)
      assert.equal(writing.y, retake.y, 'Try again and the writing switch share a row')
      await e.page.getByText('Yes keeps it on this device to practice.').waitFor()
      assert.equal(
        await e.page.getByText('Machine translation of what the speech check heard.').count(),
        1,
      )
      assert.equal(await e.page.locator('.direction').count(), 0)
      assert.equal(await e.page.locator('.heard-target ruby').count(), 1)
      assert.equal(e.state.speechCalls.length, 0, 'no audio before Yes')
      await equalAnswers(e)
      await e.page.getByRole('radio', { name: 'Romaji' }).click()
      assert.match(await e.page.locator('.heard-target').innerText(), /mizu o kudasai/)
      await e.page.getByRole('radio', { name: 'Kanji' }).click()

      await e.page.getByRole('button', { name: "Yes, that's it" }).click()
      await e.page.waitForSelector('.phrase .result .playbar')
      assert.equal(e.state.speechCalls.length, 1)
      await attemptSaved(e)
      const data = await stored(e)
      assert.deepEqual(data.deck, ['own:水をください。'])
      assert.deepEqual(data.attempt.missed_part_ids, [])
      assert.equal(data.attempt.match_percent, 100)
      await e.page.getByRole('button', { name: 'New sentence' }).click()
      await e.page.getByRole('button', { name: 'Speak Japanese' }).waitFor()
      assert.deepEqual(e.state.unhandled, [])
    } finally {
      await e.close()
    }
  })

  it('after No, sets what was said beside what was meant and sends the misses to Today', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openConfirm(e)
      await e.page.getByRole('button', { name: 'No, I meant something else' }).click()
      const field = e.page.getByLabel('What did you mean? (in English)')
      assert.equal(await field.inputValue(), '')
      assert.equal(await field.getAttribute('placeholder'), 'Type what you meant in English')
      assert.equal(await field.evaluate((el) => el === document.activeElement), true, 'focus')
      assert.equal(await e.page.locator('.meant-heard').innerText(), 'You typed: 水をください')
      const show = e.page.getByRole('button', { name: 'Show me how to say it' })
      assert.equal(await show.isDisabled(), true)
      await shot(e, 'target-denied')
      await field.fill(MEANT_ENGLISH)
      await show.click()
      await e.page.getByText('It goes to Today.').waitFor()
      await e.page.waitForSelector('.phrase .result')
      await shot(e, 'target-compare')
      assert.match(
        await e.page.locator('.missing-line').innerText(),
        /^Missing: 氷なしで \(koori nashi de, without ice\)\. It goes to Today\.$/,
      )
      assert.equal(await field.count(), 0, 'the form is one line once answered')
      assert.equal(await e.page.locator('.meant-line').count(), 1)
      await playInView(e)
      await e.page.locator('.compare').getByRole('button', { name: 'Play it' }).click()
      assert.equal(await e.page.locator('.compare .word-missing').count(), 1)
      assert.equal(await e.page.locator('.compare .word-hit').count(), 4)
      assert.equal(
        await e.page.getByRole('button', { name: /Record yourself in Japanese/ }).count(),
        1,
      )
      const data = await stored(e)
      assert.deepEqual(data.attempt.missed_part_ids, ['ja:w:氷', 'ja:w:なし', 'ja:w:で'])
      assert.ok(data.deck.includes('own:氷なしで水をください。'))
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
    } finally {
      await e.close()
    }
  })

  it('after Yes, shows a more natural way and keeps that sentence, not the one said', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.meaning = corrected('ja')
      await openConfirm(e)
      await e.page.getByRole('button', { name: "Yes, that's it" }).click()
      await e.page.getByText('A more natural way').waitFor()
      await e.page.getByText('It goes to Today.').waitFor()
      await e.page.waitForSelector('.phrase .result .playbar')
      await shot(e, 'target-natural')
      assert.equal(e.state.speechCalls[0].natural, '氷なしで水をください。')
      await playInView(e)
      const data = await stored(e)
      assert.deepEqual(data.deck, ['own:氷なしで水をください。'])
      assert.deepEqual(data.attempt.missed_part_ids, ['ja:w:氷', 'ja:w:なし', 'ja:w:で'])
    } finally {
      await e.close()
    }
  })

  it('shows romaji as typed, with the reading on its own line', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openConfirm(e, 'Japanese', 'mizu o kudasai')
      assert.equal(await e.page.locator('.heard-target').innerText(), 'mizu o kudasai')
      assert.equal(await e.page.getByText('Read as', { exact: true }).count(), 1)
      assert.match(await e.page.locator('.heard-read').innerText(), /水/)
      await shot(e, 'target-romaji')
      await e.page.getByRole('button', { name: 'Edit' }).click()
      assert.equal(await e.page.locator('.practice textarea').inputValue(), 'mizu o kudasai')
      assert.equal(await stored(e), null, 'nothing is recorded')
    } finally {
      await e.close()
    }
  })

  it('records again on Try again after a misrecognition, and saves nothing', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openTarget(e)
      e.state.ws.partial = '水を'
      e.state.ws.final = '水をください'
      await e.page.getByRole('button', { name: 'Speak Japanese' }).click()
      await e.page.getByText('Listening ·').waitFor()
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page.getByRole('button', { name: 'Try again' }).click()
      await e.page.getByText('Listening ·').waitFor()
      assert.equal(await stored(e), null)
    } finally {
      await e.close()
    }
  })

  it('records the misses once the voice is made, for a learner whose first try had none', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      e.state.phrasesAudioFailed = true
      // With no voice the phrase is not saved yet, so it has no id to record against.
      e.state.phrasesUnsaved = true
      await openCompare(e)
      assert.equal(await e.page.getByText('It goes to Today.').count(), 0)
      await e.page.getByRole('button', { name: 'Retry audio' }).click()
      await e.page.getByText('It goes to Today.').waitFor()
    } finally {
      await e.close()
    }
  })

  it('drops an answer that arrives after the screen is left', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openTarget(e)
      e.state.phrasesDelay = 800
      await e.page.locator('.practice textarea').fill('水')
      await e.page.getByRole('button', { name: 'Show the meaning' }).click()
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.waitForTimeout(1200)
      await e.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      assert.equal(await e.page.getByText('Is that what you meant to say?').count(), 0)
      assert.deepEqual(e.state.unhandled, [])
    } finally {
      await e.close()
    }
  })

  it('works typed, with no microphone and no account', async () => {
    const e = await makeEnv({ browser, ...MOBILE, mic: 'absent' })
    try {
      await openConfirm(e, 'Spanish', 'agua por favor')
      assert.equal(await e.page.getByText('You typed', { exact: true }).count(), 1)
      assert.equal(await e.page.getByText('Machine translation of what you typed.').count(), 1)
      await equalAnswers(e)
      await e.page.getByRole('button', { name: "Yes, that's it" }).click()
      await e.page.waitForSelector('.phrase .result .playbar')
      await attemptSaved(e)
      assert.deepEqual((await stored(e)).attempt.missed_part_ids, [])
    } finally {
      await e.close()
    }
  })

  it('compares Italian word by word', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openCompare(e, 'Italian', "un'acqua per favore")
      const missing = await e.page.locator('.compare .word-missing').allTextContents()
      assert.deepEqual(
        missing.map((t) => t.trim()),
        ['senza (missing)', 'ghiaccio, (missing)'],
      )
      await playInView(e)
    } finally {
      await e.close()
    }
  })

  it('saves for a signed-in learner and says so', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await openCompare(e)
      await e.page.getByText('It goes to Today.').waitFor()
      assert.equal(await e.page.evaluate((k) => localStorage.getItem(k), LEARN_KEY), null)
    } finally {
      await e.close()
    }
  })

  it('says when no sentence can be made out, and keeps the text to edit', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.meaning = { understood: false }
      await openTarget(e)
      const field = e.page.locator('.practice textarea')
      await field.fill('zzz')
      const show = e.page.getByRole('button', { name: 'Show the meaning' })
      await show.click()
      await e.page.getByRole('alert').waitFor()
      assert.equal(
        await e.page.getByRole('alert').innerText(),
        "We couldn't make out a Japanese sentence.",
      )
      assert.equal(await field.inputValue(), 'zzz')
      assert.equal(await show.isDisabled(), true)

      e.state.ws.partial = 'OK'
      e.state.ws.final = 'OK'
      await e.page.getByRole('button', { name: 'Speak Japanese' }).click()
      await e.page.getByText('Listening ·').waitFor()
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page.getByText("We didn't catch anything.").waitFor()
      assert.equal(e.state.heardCalls.length, 1, 'nothing usable is not translated')
    } finally {
      await e.close()
    }
  })

  it('offers sign up at the cap, with no Try again', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.phrasesError = [
        429,
        'The free try-it limit for today has been used up.',
        'cap_anonymous',
      ]
      await openTarget(e)
      await e.page.locator('.practice textarea').fill('水')
      await e.page.getByRole('button', { name: 'Show the meaning' }).click()
      await e.page.getByRole('button', { name: 'Sign up' }).waitFor()
      assert.equal(await e.page.getByRole('button', { name: 'Try again' }).count(), 0)
    } finally {
      await e.close()
    }
  })
})
