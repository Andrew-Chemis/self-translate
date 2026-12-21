// Speak from the target language: the direction switch, the confirm screen, Yes, No with the
// comparison, the typed path with no microphone and no account, and what cannot be made out.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MEANT_ENGLISH } from '../fixtures/spoken.ts'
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

describe('the direction switch', () => {
  it('swaps the Speak screen, stays put, hides the samples and is remembered', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.example-target:not(:empty)').first().waitFor()
      const box = await e.rect('.direction')
      const half = await e.rect('.direction .seg', 1)
      await e.page.getByRole('radio', { name: 'From Japanese' }).click()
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
      await e.page.getByRole('radio', { name: 'From English' }).click()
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
      assert.equal(await e.page.getByText('Heard as').count(), 1)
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
      assert.equal(await field.inputValue(), 'Water, please.')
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
        /^Missing: 氷なしで \(koori nashi de, ice without with\)\. It goes to Today\.$/,
      )
      assert.equal(await e.page.locator('.compare .word-missing').count(), 1)
      assert.equal(await e.page.locator('.compare .word-hit').count(), 4)
      assert.equal(
        await e.page.getByRole('button', { name: /Record yourself in Japanese/ }).count(),
        1,
      )
      const data = await stored(e)
      assert.ok(data.attempt.missed_part_ids.includes('ja:w:氷'))
      assert.ok(!data.attempt.missed_part_ids.includes('ja:w:水'))
      assert.ok(data.deck.includes('own:氷なしで水をください。'))
      await e.page.getByRole('button', { name: 'Today', exact: true }).click()
      await e.page.getByRole('heading', { name: 'Today' }).waitFor()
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
