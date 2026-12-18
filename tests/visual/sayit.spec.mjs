import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  MOBILE,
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

const sayItRadio = (page) => page.getByRole('radio', { name: 'Say it in Japanese' })

// The mock answers every unknown sentence with this target: 窓際の / 席を / お願いします.
const TARGET = '窓際の席をお願いします。'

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
    assert.equal(await e.page.getByText('窓際').count(), 0, 'the answer is hidden')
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
    assert.match(await e.page.locator('.slot').innerText(), /窓際/, 'the partial goes in the slot')
    assert.equal(
      await e.page.getByText('Listening ·').textContent(),
      'Listening · 15s left'.replace(
        '15',
        (await e.page.getByText('Listening ·').textContent()).match(/\d+/)[0],
      ),
    )
    await stopAndGrade(e)
    await shot(e, 'sayit-correct')
    assert.deepEqual(
      { mode: await mode(), rec: await rec(), slot: await slot(), actions: await actions() },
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

  it('shows Correct with no red words and a Words recognised row, without a Meaning row that repeats the grade', async () => {
    assert.equal(await e.page.locator('.grade').innerText(), 'Correct')
    assert.equal(await e.page.locator('.word-miss').count(), 0)
    assert.equal(await e.page.getByText('Meaning', { exact: true }).count(), 0)
    assert.ok(await e.page.getByText('Words recognised', { exact: true }).isVisible())
    assert.match(await e.page.locator('.slot').innerText(), /Heard as/)
  })

  it('shows Correct without red words even when one word was missed but the meaning matched', async () => {
    e.state.checkResult = {
      back_translation: 'A window seat, please.',
      verdict: 'correct',
      note: '',
    }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = '窓際の席をください'
    await heardPartial(e)
    await stopAndGrade(e)
    assert.equal(await e.page.locator('.grade').innerText(), 'Correct')
    assert.equal(await e.page.locator('.word-miss').count(), 0)
  })

  it('grades Close and marks the missed words in red', async () => {
    e.state.checkResult = {
      back_translation: 'A seat by the window.',
      verdict: 'close',
      note: 'Missing the polite ending.',
    }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = '窓際の席'
    await heardPartial(e)
    await stopAndGrade(e)
    await shot(e, 'sayit-close')
    assert.equal(await e.page.locator('.grade').innerText(), 'Close')
    assert.ok((await e.page.locator('.word-miss').count()) > 0)
  })

  it('grades Not yet when the meaning is off', async () => {
    e.state.checkResult = { back_translation: 'Hello.', verdict: 'off', note: '' }
    await e.page.locator('.sayit .record').click()
    e.state.ws.final = 'こんにちは'
    await heardPartial(e)
    await stopAndGrade(e)
    await shot(e, 'sayit-not-yet')
    assert.equal(await e.page.locator('.grade').innerText(), 'Not yet')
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
      back_translation: 'A window seat, please.',
      verdict: 'correct',
      note: '',
    }
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    const start = await e.rect('.slot')
    await e.page.getByLabel('Type your answer in Japanese').fill(TARGET)
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.locator('.grade:not(:empty)').waitFor()
    await shot(e, 'sayit-typed')
    assert.equal(await e.page.locator('.grade').innerText(), 'Correct')
    assert.deepEqual(await e.rect('.slot'), start)
  })

  it('returns to Learn with See the answer', async () => {
    await e.page.getByRole('button', { name: 'See the answer' }).click()
    await e.page.locator('.sentence').waitFor()
    assert.match(await e.page.locator('.sentence').innerText(), /窓際/)
  })

  it('has no wrapped button text', async () => {
    await sayItRadio(e.page).click()
    assert.deepEqual(await wrappedButtons(e.page), [])
  })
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
        ['Correct', 'Close', 'Not yet'].includes(await e.page.locator('.grade').innerText()),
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
    const box = await field.boundingBox()
    assert.ok(box.y + box.height <= 844 - (await e.rect('.tabbar')).h)
  })
})
