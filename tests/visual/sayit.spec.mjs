import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  MOBILE,
  launch,
  makeEnv,
  openExample,
  recordCount,
  settle,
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

const sayItRadio = (page) => page.getByRole('radio', { name: 'Say it in Japanese' })

// The first example the mock shows is "I like cats and dogs.": 私は / 猫と犬 / が好きです.
const TARGET = '私は猫と犬が好きです。'

async function openSayIt(e) {
  await openExample(e)
  await sayItRadio(e.page).click()
  await e.page.waitForSelector('.sayit .record')
}

async function say(e, final) {
  e.state.ws.final = final
  e.state.ws.partial = final.slice(0, 4)
  await e.page.locator('.sayit .record').click()
  await heardPartial(e)
}

/** Listening has started and the mock's partial transcript is in the slot. */
async function heardPartial(e) {
  await e.page.getByText('Listening ·').waitFor()
  await e.page.waitForFunction(
    () => !/appears here/.test(document.querySelector('.sayit .slot')?.innerText ?? 'appears here'),
  )
}

async function stopAndGrade(e) {
  await e.page.getByRole('button', { name: 'Stop recording' }).click()
  await e.page.locator('.grade:not(:empty)').waitFor({ timeout: 8000 })
}

describe('Say it', () => {
  let e
  before(async () => {
    e = await makeEnv({ browser, ...MOBILE })
    await openSayIt(e)
  })
  after(async () => e.close())

  it('is a mode of the card, not a stacked card or a bottom button', async () => {
    assert.equal(await e.page.locator('.card.sayit').count(), 0)
    assert.equal(await e.page.locator('.phrase .sayit').count(), 1)
    assert.equal(await e.page.getByText('from English').count(), 0)
    assert.equal(await e.page.getByText('猫').count(), 0, 'the answer is hidden')
    await shot(e, 'sayit-idle')
    assert.ok((await recordCount(e.page)) <= 1)
  })

  it('keeps the Say it segment and the record button still across idle, recording and graded', async () => {
    const mode = () => e.rect('.mode-row [role=radio]', 1)
    const rec = () => e.rect('.sayit .record')
    const slot = () => e.rect('.slot')
    const actions = () => e.rect('.sayit-actions')
    const idle = {
      mode: await mode(),
      rec: await rec(),
      slot: await slot(),
      actions: await actions(),
    }
    await say(e, TARGET)
    await shot(e, 'sayit-recording')
    assert.deepEqual(
      { mode: await mode(), rec: await rec(), slot: await slot(), actions: await actions() },
      idle,
      'recording',
    )
    assert.match(await e.page.locator('.slot').innerText(), /私は/, 'the partial goes in the slot')
    assert.equal(
      await e.page.getByText('Listening ·').textContent(),
      'Listening · 15s left'.replace(
        '15',
        (await e.page.getByText('Listening ·').textContent()).match(/\d+/)[0],
      ),
    )
    await stopAndGrade(e)
    await shot(e, 'sayit-correct')
    // The next step stands between the heading and the actions once the answer is right.
    assert.deepEqual(
      { mode: await mode(), rec: await rec(), slot: await slot(), actions: idle.actions },
      idle,
      'graded',
    )
    assert.equal(
      await e.page.locator('.sayit .record').innerText(),
      'Try again',
      'the round button stays mounted',
    )
    assert.equal(await e.page.locator('.record').count(), 1)
  })

  it('shows the meaning heading with no red words, no word count and no Meaning row that repeats the grade', async () => {
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: matches')
    assert.equal(await e.page.locator('.word-miss').count(), 0)
    assert.equal(await e.page.getByText('Meaning', { exact: true }).count(), 0)
    assert.equal(await e.page.getByText(/\d+ of \d+ words heard\./).count(), 0)
    assert.equal(await e.page.locator('.legend').count(), 0)
    assert.match(await e.page.locator('.slot').innerText(), /Heard as/)
  })

  it('shows the meaning heading without red words even when one word was missed but the meaning matched', async () => {
    e.state.checkResult = {
      back_translation: 'I like cats and dogs.',
      verdict: 'correct',
      note: '',
    }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = '私は猫と犬が好きだ'
    await heardPartial(e)
    await stopAndGrade(e)
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: matches')
    assert.equal(await e.page.locator('.word-miss').count(), 0)
  })

  it('grades close and marks the missed words in red', async () => {
    e.state.checkResult = {
      back_translation: 'I like cats.',
      verdict: 'close',
      note: 'Missing the polite ending.',
    }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = '私は猫と'
    await heardPartial(e)
    await stopAndGrade(e)
    await shot(e, 'sayit-close')
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: close')
    assert.ok((await e.page.locator('.word-miss').count()) > 0)
  })

  it('grades not yet when the meaning is off', async () => {
    e.state.checkResult = { back_translation: 'Hello.', verdict: 'off', note: '' }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = 'こんにちは'
    await heardPartial(e)
    await stopAndGrade(e)
    await shot(e, 'sayit-not-yet')
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: not yet')
    assert.equal(
      await e.page.getByText('Try again', { exact: true }).count(),
      1,
      'only the button says Try again',
    )
  })

  it('says so when nothing was heard, without moving the button', async () => {
    const start = await e.rect('.sayit .record')
    e.state.ws.mode = 'silent'
    await e.page.locator('.sayit .record').click()
    await e.page.getByText('Listening ·').waitFor()
    await e.page.getByRole('button', { name: 'Stop recording' }).click()
    await e.page.getByRole('alert').waitFor()
    await shot(e, 'sayit-no-speech')
    assert.deepEqual(await e.rect('.sayit .record'), start)
    e.state.ws.mode = 'ok'
  })

  it('grades a typed answer, with no microphone needed', async () => {
    e.state.checkResult = {
      back_translation: 'I like cats and dogs.',
      verdict: 'correct',
      note: '',
    }
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    const start = await e.rect('.slot')
    await e.page.getByLabel('Type your answer in Japanese').fill(TARGET)
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.locator('.grade:not(:empty)').waitFor()
    await shot(e, 'sayit-typed')
    assert.equal(await e.page.getByText(/speech engine heard/).count(), 0)
    await e.page.getByText('Meaning we read', { exact: true }).waitFor()
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: matches')
    assert.deepEqual(await e.rect('.slot'), start)
  })

  it('fills the box with the tapped pieces and calls them placed', async () => {
    e.state.checkResult = {
      back_translation: 'I like cats and dogs.',
      verdict: 'correct',
      note: '',
    }
    await e.page.getByRole('button', { name: 'Try again' }).click()
    for (const piece of ['私は', '猫と犬', 'が好きです']) {
      await e.page.getByRole('button', { name: `Add: ${piece},` }).click()
    }
    assert.equal(
      await e.page.getByLabel('Type your answer in Japanese').inputValue(),
      TARGET.slice(0, -1),
    )
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.locator('.grade:not(:empty)').waitFor()
    assert.equal(await e.page.locator('.grade').innerText(), 'Built from pieces')
    await e.page.getByText(/8 of 8 words placed\./).waitFor()
    assert.equal(await e.page.getByText(/speech engine heard/).count(), 0)
    await e.page.getByText('Meaning we read', { exact: true }).waitFor()
    assert.equal(await e.page.locator('.grade-row .gi.on').count(), 1)
    assert.equal(
      await e.page.locator('.grade.grade-correct').count(),
      1,
      'the tick, not the near mark',
    )
    await shot(e, 'sayit-placed')
  })

  it('returns to Learn with See the answer', async () => {
    await e.page.getByRole('button', { name: 'Try again' }).click()
    await e.page.getByRole('button', { name: 'See the answer' }).click()
    await e.page.locator('.sentence').waitFor()
    assert.match(await e.page.locator('.sentence').innerText(), /猫/)
  })

  it('has no wrapped button text', async () => {
    await sayItRadio(e.page).click()
    assert.deepEqual(await wrappedButtons(e.page), [])
  })
})

/** Your own sentence, open on Say it with the typed box showing. */
async function openTyped(e, english = 'Where is the bathroom?') {
  await e.go('/')
  await e.page.locator('.practice textarea').fill(english)
  await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
  await sayItRadio(e.page).click()
  await e.page.getByRole('button', { name: 'Type it instead' }).click()
}

const box = (e) => e.page.getByLabel('Type your answer in Japanese')

async function check(e, text, result) {
  e.state.checkResult = result
  await box(e).fill(text)
  await e.page.getByRole('button', { name: 'Check', exact: true }).click()
  await e.page.locator('.grade:not(:empty)').waitFor()
  await settle(e.page)
}

describe('After a check', () => {
  const OFF = {
    back_translation: 'Where is the station?',
    verdict: 'off',
    note: 'You said station.',
  }
  const OK = { back_translation: 'Where is the bathroom?', verdict: 'correct', note: 'Natural.' }
  let e
  before(async () => {
    e = await makeEnv({ browser, ...MOBILE })
  })
  after(async () => e.close())

  const another = () => e.page.getByRole('button', { name: 'Say another sentence' })

  it('gives the reason before the missed word, and never calls a wrong meaning close', async () => {
    await openTyped(e)
    const check0 = await e.rect('.check-btn')
    await check(e, '駅はどこですか', OFF)
    assert.equal(await e.page.locator('.grade').innerText(), 'Meaning: not yet')
    assert.doesNotMatch(await e.page.locator('.sayit').innerText(), /\bclose\b/i)
    const order = await e.page.evaluate(() =>
      ['.check-tip', '.kv', '.not-heard', '.word-miss'].map(
        (q) => document.querySelector(q).getBoundingClientRect().top,
      ),
    )
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
      'note, meaning, missed words, marks',
    )
    assert.match(await e.page.locator('.not-heard').innerText(), /トイレ \(といれ, toire\)/)
    assert.equal(await e.page.locator('.bank, .legend').count(), 0)
    assert.equal(await another().count(), 0)
    assert.deepEqual(await e.rect('.check-btn'), check0, 'Try again takes the box of Check')
  })

  it('drops the result as soon as the answer is edited', async () => {
    await box(e).press('End')
    await box(e).pressSequentially('x')
    assert.equal(await e.page.locator('.heard').count(), 0)
    assert.equal(await e.page.locator('.grade').innerText(), '')
    assert.equal(await e.page.locator('.bank').count(), 1)
  })

  it('clears and focuses the box with Try again', async () => {
    await check(e, '駅はどこですか', OFF)
    await e.page.getByRole('button', { name: 'Try again' }).click()
    assert.equal(await box(e).inputValue(), '')
    assert.ok(await box(e).evaluate((el) => el === document.activeElement))
    assert.equal(await e.page.locator('.heard').count(), 0)
  })

  it('offers one next step in view after a right answer, which opens an empty composer', async () => {
    await check(e, 'トイレはどこですか', OK)
    assert.equal(await e.page.locator('.bank, .legend').count(), 0)
    assert.equal(await e.page.getByRole('button', { name: 'See the answer' }).count(), 0)
    const next = await another().boundingBox()
    const nav = await e.rect('.tabbar')
    assert.ok(next.y >= 0 && next.y + next.height <= nav.y, `the next step is at ${next.y}`)
    await box(e).press('Enter')
    assert.equal(await e.page.locator('.heard').count(), 1, 'a second Enter keeps the result')
    await another().click()
    assert.equal(await e.page.locator('.practice textarea').inputValue(), '')
    assert.deepEqual(
      await e.page.evaluate(() => [document.activeElement.classList.contains('record'), scrollY]),
      [true, 0],
    )
  })

  it('says nothing about the meaning when it could not be checked', async () => {
    await openTyped(e)
    e.state.checkError = [500, 'internal', 'down']
    await check(e, '駅はどこですか', undefined)
    assert.equal(await e.page.locator('.grade').innerText(), 'Words: some matched')
    assert.equal(await e.page.getByText(/^Meaning/).count(), 0)
    e.state.checkError = null
  })

  it('ignores the Enter that confirms a keyboard conversion', async () => {
    await openTyped(e)
    const calls = e.state.checkCalls
    await box(e).fill('えき')
    await box(e).evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }),
      ),
    )
    await e.page.waitForTimeout(200)
    assert.equal(e.state.checkCalls, calls)
  })
})

describe('Pieces and hint for a beginner', () => {
  for (const script of [null, 'romaji']) {
    it(`shows Latin letters with ${script ?? 'no'} writing chosen`, async () => {
      const e = await makeEnv({ browser, ...MOBILE, w: 320 })
      try {
        if (script) {
          await e.go('/')
          await e.page.evaluate((s) => localStorage.setItem('self-translate.script', s), script)
        }
        await openTyped(e, 'Water, please.')
        const pieces = await e.page
          .locator('.bank-pieces .tile')
          .evaluateAll((els) =>
            els.map((b) => ({ text: b.textContent, h: b.getBoundingClientRect().height })),
          )
        assert.ok(pieces.length >= 2)
        for (const p of pieces) {
          assert.match(p.text, /[a-z]/)
          assert.ok(p.h >= 56, `${p.text} is ${p.h} px high`)
        }
        assert.ok(await e.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        for (const name of ['Add: 水を,', 'Add: ください,'])
          await e.page.getByRole('button', { name }).click()
        assert.equal(await box(e).inputValue(), '水をください')
        await e.page.getByRole('button', { name: 'Say it aloud' }).click()
        await e.page.getByRole('button', { name: 'Hint' }).click()
        assert.match(await e.page.locator('.slot').innerText(), /mizu o/)
      } finally {
        await e.close()
      }
    })
  }
})

describe('Spanish and Italian pieces', () => {
  for (const name of ['Spanish', 'Italian']) {
    it(`${name}: shows each once, all the same height`, async () => {
      const e = await makeEnv({ browser, ...MOBILE })
      try {
        await e.go('/')
        await e.page.getByRole('radio', { name }).click()
        await openExample(e)
        await e.page.getByRole('radio', { name: /^Say it in/ }).click()
        await e.page.getByRole('button', { name: 'Type it instead' }).click()
        assert.equal(await e.page.locator('.tile-romaji').count(), 0)
        const heights = await e.page
          .locator('.bank-pieces .tile')
          .evaluateAll((els) => els.map((b) => b.getBoundingClientRect().height))
        assert.equal(new Set(heights).size, 1)
      } finally {
        await e.close()
      }
    })
  }
})

describe('Say it without a microphone path', () => {
  it('works for an anonymous visitor by typing alone', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openSayIt(e)
      await e.page.getByRole('button', { name: 'Type it instead' }).click()
      await e.page.getByLabel('Type your answer in Japanese').fill('こんにちは')
      await e.page.keyboard.press('Enter')
      await e.page.locator('.grade:not(:empty)').waitFor()
      assert.ok(
        ['Meaning: matches', 'Meaning: close', 'Meaning: not yet'].includes(
          await e.page.locator('.grade').innerText(),
        ),
      )
    } finally {
      await e.close()
    }
  })

  it('shows the hint in the slot without moving it', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openSayIt(e)
      const slot = await e.rect('.slot')
      await e.page.getByRole('button', { name: 'Hint' }).click()
      assert.match(await e.page.locator('.slot').innerText(), /Starts with/)
      assert.deepEqual(await e.rect('.slot'), slot)
    } finally {
      await e.close()
    }
  })
})

describe('The record dock at 390x844', () => {
  let e
  before(async () => {
    e = await makeEnv({ browser, ...MOBILE })
  })
  after(async () => e.close())

  const inside = (inner, outer) =>
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h

  async function assertDocked(selector) {
    const dock = await e.rect('.dock')
    const nav = await e.rect('.tabbar')
    assert.ok(inside(await e.rect(selector), dock), `${selector} is inside the dock`)
    assert.equal(dock.y + dock.h, nav.y, 'the dock ends where the tab bar starts')
    assert.equal(await e.page.locator('.dock').count(), 1, 'one docked control')
  }

  async function assertPhraseInView() {
    const phrase = await e.rect('.phrase-english')
    const dock = await e.rect('.dock')
    assert.ok(phrase.y >= 0 && phrase.y + phrase.h <= dock.y, 'the phrase is above the dock')
  }

  async function assertScrollsClear() {
    await e.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await settleBriefly()
    const dock = await e.rect('.dock')
    const last = await e.page.evaluate(() => {
      const r = document.querySelector('main').lastElementChild.getBoundingClientRect()
      return r.bottom
    })
    assert.ok(last <= dock.y + 0.5, 'the last content clears the dock')
    await e.page.evaluate(() => window.scrollTo(0, 0))
  }

  const settleBriefly = () => e.page.waitForTimeout(100)

  it('docks Record yourself in Learn, above the tab bar', async () => {
    await openExample(e)
    await assertDocked('.attempt .btn')
    await assertScrollsClear()
    await shot(e, 'dock-learn-idle')
  })

  it('docks the Say it record button, with the phrase in view while recording', async () => {
    await sayItRadio(e.page).click()
    await e.page.waitForSelector('.sayit .record')
    await assertDocked('.sayit .record')
    await assertPhraseInView()
    await shot(e, 'dock-sayit-idle')
    e.state.ws.final = TARGET
    e.state.ws.partial = TARGET.slice(0, 4)
    await e.page.locator('.sayit .record').click()
    await heardPartial(e)
    await assertDocked('.sayit .record')
    await assertPhraseInView()
    assert.ok(
      inside(await e.rect('.dock .status-line'), await e.rect('.dock')),
      'the status line stays in the dock',
    )
    await shot(e, 'dock-sayit-recording')
    await stopAndGrade(e)
    await assertScrollsClear()
  })

  it('takes the dock away while the typed field is open, so nothing covers it', async () => {
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    assert.equal(await e.page.locator('.dock').isVisible(), false)
    const field = e.page.getByLabel('Type your answer in Japanese')
    await field.focus()
    const dims = await field.boundingBox()
    assert.ok(dims.y + dims.height <= 844 - (await e.rect('.tabbar')).h)
  })
})
