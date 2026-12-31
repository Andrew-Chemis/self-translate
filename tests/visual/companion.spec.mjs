import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  LEARN_KEY,
  MOBILE,
  launch,
  makeEnv,
  openExample,
  seedDue,
  settle,
  shot,
  watchButtons,
  wrappedButtons,
} from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const learned = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), LEARN_KEY)

/** Says an answer in Say it and waits for its result; `verdict` is what the meaning check finds. */
async function sayAloud(e, text, verdict) {
  e.state.ws.final = text
  e.state.checkResult = { back_translation: 'I like cats, dogs.', verdict, note: '' }
  await e.page.locator('.sayit .record').click()
  await e.page.getByText('Listening ·').waitFor()
  await e.page.waitForTimeout(500)
  await e.page.getByRole('button', { name: 'Stop recording' }).click()
  await e.page.locator('.not-heard').waitFor()
}

/** The visible controls are at least 44 px high and none wraps its label. */
async function controlsFit(e) {
  const small = await e.page.evaluate(() =>
    [...document.querySelectorAll('button, [role=radio]')]
      .filter((el) => el.getBoundingClientRect().width > 0 && !el.closest('footer'))
      .filter((el) => el.getBoundingClientRect().height < 44)
      .map((el) => el.textContent.trim()),
  )
  assert.deepEqual(small, [])
  assert.deepEqual(await wrappedButtons(e.page), [])
}

describe('miss, drill, review and proof', () => {
  let e
  before(async () => {
    e = await makeEnv({ browser, ...MOBILE })
  })
  after(async () => e.close())

  it('shows the miss in view, names the words not heard and drills the first sound', async () => {
    await openExample(e)
    await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await sayAloud(e, '私は猫犬が好きです', 'close')
    await settle(e.page)
    assert.match(await e.page.locator('.not-heard').innerText(), /Not heard: と/)
    const top = await e.page.locator('.not-heard').boundingBox()
    assert.ok(top && top.y >= 0 && top.y < 700, `the result starts at ${top?.y}`)
    await e.page.getByText('Progress saved.').waitFor()
    assert.equal(await e.page.getByText(/pronunciation score|weakest sound/i).count(), 0)
    await shot(e, 'companion-missed-sounds')
    await e.page.getByRole('button', { name: 'Drill the first missed sound' }).click()
    const drill = e.page.locator('.drill')
    await drill.getByRole('heading', { name: /^Drill / }).waitFor()
    const button = await e.page
      .getByRole('button', { name: 'Drill the first missed sound' })
      .boundingBox()
    const opened = await drill.boundingBox()
    assert.ok(
      opened.y > button.y && opened.y - (button.y + button.height) < 40,
      'the drill opens under its button',
    )
    await e.page.getByRole('button', { name: 'Hear it slowly' }).click()
    const still = await watchButtons(e.page, { scope: '.drill-actions' })
    await e.page.getByRole('button', { name: 'Type it instead' }).last().click()
    await e.page.locator('.drill textarea').fill('と')
    await e.page.getByRole('button', { name: 'Check the word' }).click()
    await e.page.getByRole('button', { name: 'I said it' }).click()
    await e.page.getByText('Marked as said, from your own rating.').waitFor()
    const watched = await still()
    assert.deepEqual(watched.bad, [], 'typing and rating move no drill control')
    await shot(e, 'companion-drill')
    await controlsFit(e)
    await e.page.getByRole('button', { name: 'Back to the full phrase' }).click()
    await sayAloud(e, '私は猫と犬が好きです', 'correct')
    await e.page.waitForFunction(
      (key) => JSON.parse(localStorage.getItem(key) ?? '{}').attempts?.length === 3,
      LEARN_KEY,
    )
    const data = await learned(e.page)
    assert.deepEqual(
      data.attempts.map((a) => a.mode),
      ['full', 'drill', 'full'],
    )
    assert.ok(Object.keys(data.states).length > 3)
    assert.equal(data.attempts[0].phrase_key, data.deck[0].key)
  })

  it('offers a build up when the attempt stopped early', async () => {
    await openExample(e)
    await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await sayAloud(e, '私は猫と', 'off')
    await e.page.getByRole('button', { name: /^Build up from / }).waitFor()
    assert.equal(
      await e.page.getByRole('button', { name: 'Drill the first missed sound' }).count(),
      0,
    )
  })

  it('works without a microphone: romaji and the word bank feed the same store and drill', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(f)
      await f.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await f.page.getByRole('button', { name: 'Type it instead' }).click()
      await f.page
        .getByLabel('Type your answer in Japanese')
        .fill('watashi wa neko inu ga suki desu')
      f.state.checkResult = { back_translation: 'I like cats, dogs.', verdict: 'close', note: '' }
      await f.page.getByRole('button', { name: 'Check', exact: true }).click()
      await f.page.locator('.not-heard').getByText('と').waitFor()
      await f.page.getByText('Progress saved.').waitFor()
      await f.page.getByRole('button', { name: 'Drill the first missed word' }).click()
      await f.page.getByRole('heading', { name: /^Drill / }).waitFor()
      await f.page.getByRole('button', { name: 'Type it instead' }).last().click()
      await f.page.getByRole('button', { name: 'Add: と,' }).click()
      await f.page.getByRole('button', { name: 'Check the word' }).click()
      await f.page.getByRole('button', { name: 'Not yet' }).click()
      await f.page.getByText('Marked not yet, so it stays in your review.').waitFor()
      await controlsFit(f)
      await f.page.waitForFunction(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}').attempts?.length === 2,
        LEARN_KEY,
      )
      const data = await learned(f.page)
      assert.deepEqual(
        data.attempts.map((a) => a.mode),
        ['full', 'drill'],
      )
      assert.ok(data.attempts[0].missed_part_ids.some((id) => id.startsWith('ja:w:')))
      assert.ok(data.attempts[0].missed_part_ids.every((id) => !id.startsWith('ja:s:')))
      assert.equal(data.attempts[1].match_percent, 0)
      await shot(f, 'companion-no-mic')
    } finally {
      await f.close()
    }
  })

  it('does not store the words a right answer did without', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(f)
      await f.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await sayAloud(f, '私は猫も犬も好きです', 'correct')
      assert.match(await f.page.locator('.not-heard').innerText(), /^Right, said another way/)
      await f.page.getByText('Progress saved.').waitFor()
      const data = await learned(f.page)
      assert.deepEqual(data.attempts[0].missed_part_ids, [])
      assert.equal(await f.page.getByRole('button', { name: /^Drill / }).count(), 0)
      await shot(f, 'sayit-other-words')
    } finally {
      await f.close()
    }
  })

  it("keeps a visitor's own sentence for Today", async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await f.page.locator('textarea').first().fill('Nice to meet you.')
      await f.page.getByRole('button', { name: 'Translate to Japanese' }).click()
      await f.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await sayAloud(f, 'こんにちは', 'off')
      await f.page.getByText('Progress saved.').waitFor()
      const data = await learned(f.page)
      assert.match(data.deck[0].key, /^own:/)
      assert.ok(data.attempts[0].missed_part_ids.length > 0)
    } finally {
      await f.close()
    }
  })

  it('builds an answer from the word bank', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(f)
      await f.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await f.page.getByRole('button', { name: 'Type it instead' }).click()
      for (const piece of ['私は', '猫と犬', 'が好きです'])
        await f.page.getByRole('button', { name: `Add: ${piece},` }).click()
      assert.equal(
        await f.page.getByLabel('Type your answer in Japanese').inputValue(),
        '私は猫と犬が好きです',
      )
      await f.page.getByRole('button', { name: 'Check', exact: true }).click()
      await f.page.locator('.grade:not(:empty)').waitFor()
      assert.equal(await f.page.locator('.grade').innerText(), 'Built from pieces')
      assert.equal(await f.page.locator('.not-heard').innerText(), 'Every word was placed.')
      await controlsFit(f)
    } finally {
      await f.close()
    }
  })

  const today = (page) => page.getByRole('button', { name: 'Today', exact: true })
  const begin = (page) => page.getByRole('button', { name: "Start today's session" })
  const onStep = (page) =>
    page.evaluate(
      () => document.activeElement?.matches('.step') && document.activeElement.innerText,
    )

  it('says the due sentences whole, counts the streak and sums up in three lines', async () => {
    await e.go('/')
    await seedDue(e.page, { sentences: ['Nice to meet you.', 'Water, please.'] })
    await today(e.page).click()
    await e.page.getByRole('button', { name: 'Speak', exact: true }).click()
    await e.page.locator('.practice .record').waitFor()
    assert.equal(await e.page.locator('.due-line').count(), 0, 'the first screen has no due line')
    assert.equal(await e.page.locator('.nav-dot').evaluate((n) => getComputedStyle(n).opacity), '1')
    await today(e.page).click()
    await e.page.getByText('Your practice is kept on this device.').waitFor()
    assert.equal(
      await e.page.locator('.today-streak').count(),
      0,
      'no streak before a first session',
    )
    assert.equal(await e.page.getByRole('heading', { name: 'Weekly proof' }).count(), 0)
    assert.equal(
      await e.page.locator('.today-plan').innerText(),
      '2 sentences to say, about 4 minutes.',
    )
    await begin(e.page).click()
    assert.equal(await e.page.getByRole('heading', { name: 'Weekly proof' }).count(), 0)
    for (const n of [1, 2]) {
      await e.page.getByText(`Sentence ${n} of 2`).waitFor()
      assert.equal(await onStep(e.page), `Sentence ${n} of 2`)
      assert.ok((await e.page.locator('.step').boundingBox()).y >= 0, 'the counter is in view')
      assert.equal(await e.page.getByRole('heading', { name: /^Drill/ }).count(), 0)
      if (n === 1) await shot(e, 'companion-today-session')
      const skip = await e.page.getByRole('button', { name: 'Skip' }).boundingBox()
      await e.page.getByRole('button', { name: 'Type it instead' }).click()
      await e.page.getByLabel(/Type your answer/).fill('はじめまして')
      const right = (await e.page.locator('.phrase-english').innerText()) === 'Nice to meet you.'
      e.state.checkResult = {
        back_translation: 'Nice to meet you.',
        verdict: right ? 'correct' : 'off',
        note: '',
      }
      await e.page.getByRole('button', { name: 'Check', exact: true }).click()
      const next = e.page.getByRole('button', { name: 'Next sentence' })
      await next.waitFor()
      assert.equal((await next.boundingBox()).width, skip.width)
      await e.page.getByText(/^Progress saved/).waitFor()
      await controlsFit(e)
      await next.click()
    }
    await e.page.getByText('Done for today').waitFor()
    assert.equal(await onStep(e.page), 'Done for today')
    const lines = await e.page.locator('.feedback li').allInnerTexts()
    assert.equal(lines.length, 3)
    assert.equal(lines[0], 'Practiced today: 2 sentences, 1 right.')
    assert.match(lines[1], /^Still to learn: the word 水/)
    assert.match(lines[2], /^Next: /)
    assert.equal(
      await e.page.locator('.feedback').getByRole('button').count(),
      0,
      'the proof is offered once, in its row',
    )
    assert.match(await e.page.locator('.today-streak').innerText(), /1-day streak/)
    await shot(e, 'companion-today-done')
    const data = await learned(e.page)
    assert.equal(Object.values(data.sessions).filter((s) => s.finished).length, 1)
  })

  it('does not finish a day in which every sentence was skipped', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await seedDue(f.page)
      await today(f.page).click()
      await begin(f.page).click()
      await f.page.getByRole('button', { name: 'Skip' }).click()
      await f.page.getByText('You skipped every sentence. They are still here').waitFor()
      assert.ok(await begin(f.page).evaluate((el) => el === document.activeElement))
      assert.equal(await f.page.getByText('Done for today').count(), 0)
      const data = await learned(f.page)
      assert.equal(Object.values(data.sessions).filter((s) => s.finished).length, 0)
      await shot(f, 'today-skipped')
    } finally {
      await f.close()
    }
  })

  it('keeps a finished day finished when a second round is left', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await seedDue(f.page, { finishedToday: true })
      await today(f.page).click()
      await f.page.getByRole('heading', { name: 'Ready to try again' }).waitFor()
      await f.page.getByRole('button', { name: 'Practice again' }).click()
      await f.page.getByText('Sentence 1 of 1').waitFor()
      await f.page.getByRole('button', { name: 'Skip' }).click()
      await f.page.getByText('You skipped every sentence.').waitFor()
      const data = await learned(f.page)
      assert.equal(Object.values(data.sessions).filter((s) => s.finished).length, 1)
    } finally {
      await f.close()
    }
  })

  it('runs a proof in its own view, judges each reply and compares it with the last proof', async () => {
    await e.go('/')
    await seedDue(e.page, { proofs: [{ used: 1, total: 2, daysAgo: 14 }] })
    await e.page.getByRole('button', { name: 'Today', exact: true }).click()
    await e.page.getByRole('button', { name: 'Take the proof' }).click()
    await e.page.getByRole('heading', { name: /^Proof: / }).waitFor()
    assert.equal(
      await e.page.getByRole('heading', { name: 'Today', exact: true }).count(),
      0,
      'Today is replaced',
    )
    assert.equal(await e.page.evaluate(() => scrollY), 0)
    await e.page.getByRole('button', { name: 'Take the proof' }).click()
    await e.page.getByRole('button', { name: 'Say your reply' }).waitFor()
    assert.match(await e.page.locator('.proof-turn').innerText(), /Turn 1 of 6/)
    assert.equal(await e.page.getByRole('heading', { name: 'Your phrases' }).count(), 1)
    await e.page.getByRole('button', { name: 'Show English' }).click()
    await e.page.locator('.partner-line').getByText('Nice to meet you.').waitFor()
    await shot(e, 'companion-proof')
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    const partner = () => e.page.locator('.partner-line .target').innerText()
    const heard = new Set([await partner()])
    for (let i = 0; i < 3; i++) {
      await e.page.getByLabel(/Type your reply/).fill('はじめまして')
      await e.page.getByRole('button', { name: 'Send' }).click()
      if (i < 2) {
        await e.page.getByText(`${i + 1} of 3 replies judged`).waitFor()
        heard.add(await partner())
      }
    }
    assert.equal(heard.size, 3, 'the partner does not repeat one line')
    await e.page.getByText(/Used 1 of your 1 word\./).waitFor()
    await e.page.getByText(/Up from 1 of your 2 words on /).waitFor()
    assert.doesNotMatch(await e.page.locator('.proof').innerText(), /%/)
    await e.page.getByText(/set to retest on [A-Z][a-z]{2} \d+/).waitFor()
    assert.equal(await e.page.getByText(/Proof score/).count(), 0)
    assert.ok((await e.page.locator('.judged').count()) >= 1)
    await shot(e, 'companion-proof-done')
    assert.equal(e.state.proofCalls.length, 4)
    const data = await learned(e.page)
    assert.equal(data.proofs.length, 2)
    assert.ok(Date.parse(data.proofs[1].retest_at) - Date.now() > 6.9 * 86_400_000)
    assert.equal(JSON.stringify(data.proofs[1]).match(/mp3|audio/i), null)
    assert.ok(data.attempts.some((a) => a.mode === 'proof'))
    await controlsFit(e)
  })

  it('reads the partner in the script the learner chose, and says a first proof is a baseline', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await f.page.evaluate(() => localStorage.setItem('self-translate.script', 'romaji'))
      await f.page.reload()
      await seedDue(f.page, { started: true })
      await f.page.getByRole('button', { name: 'Today', exact: true }).click()
      await f.page.getByRole('button', { name: 'Take the proof' }).click()
      await f.page.getByRole('button', { name: 'Take the proof' }).click()
      await f.page.getByRole('button', { name: 'Say your reply' }).waitFor()
      assert.equal(await f.page.locator('.partner-line .target').innerText(), 'hajimemashite.')
      await f.page.getByRole('button', { name: 'Type it instead' }).click()
      for (let i = 0; i < 3; i++) {
        await f.page.getByLabel(/Type your reply/).fill('はじめまして')
        await f.page.getByRole('button', { name: 'Send' }).click()
        if (i < 2) await f.page.getByText(`${i + 1} of 3 replies judged`).waitFor()
      }
      await f.page.getByText('First proof: this is your baseline.').waitFor()
    } finally {
      await f.close()
    }
  })

  it('shows a cap message on the proof and offers an account to an anonymous visitor', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await seedDue(f.page, { started: true })
      f.state.proofError = [429, 'The free try-it limit for today has been used up.', 'cap_ip']
      await f.page.getByRole('button', { name: 'Today', exact: true }).click()
      await f.page.getByRole('button', { name: 'Take the proof' }).click()
      await f.page.getByRole('button', { name: 'Take the proof' }).click()
      await f.page.getByText('Free proofs are used up for today.').waitFor()
      await f.page.getByRole('button', { name: 'Sign up', exact: true }).waitFor()
      assert.equal(
        await f.page.locator('.partner-line').evaluate((n) => getComputedStyle(n).visibility),
        'hidden',
      )
      const button = await f.page.locator('.proof-actions').boundingBox()
      const notice = await f.page.getByRole('alert').first().boundingBox()
      assert.ok(
        notice.y >= button.y + button.height - 1 && notice.y - (button.y + button.height) < 40,
        'the error sits under the action button',
      )
      await shot(f, 'companion-proof-cap')
    } finally {
      await f.close()
    }
  })
})

describe('Signed in home', () => {
  it('lands on Today when something is due, behind a Speak tab and four tabs in all', async () => {
    const f = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await f.go('/')
      await f.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      const names = await f.page.locator('.tabbar .nav').allInnerTexts()
      assert.deepEqual(names, ['Speak', 'Today', 'History', 'Account'])
      await f.page.getByRole('button', { name: 'Speak', exact: true }).click()
      await f.page.getByRole('button', { name: /^\d+ saved · \d+ due · \d+-day streak$/ }).click()
      await f.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      await f.page.getByRole('button', { name: 'History', exact: true }).click()
      await f.page.getByRole('button', { name: 'Review due in Today' }).click()
      await f.page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
      assert.equal(await f.page.locator('.progress').count(), 0)
    } finally {
      await f.close()
    }
  })
})
