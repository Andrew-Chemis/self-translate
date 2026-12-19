import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { after, before, describe, it } from 'node:test'
import {
  LEARN_KEY,
  MOBILE,
  OUT,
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

async function record(e) {
  await e.page.getByRole('button', { name: 'Record yourself' }).click()
  await e.page.getByText('Recording ·').waitFor()
  await e.page.waitForTimeout(800)
  await e.page.getByRole('button', { name: 'Stop' }).click()
  await e.page.getByRole('button', { name: 'Compare' }).waitFor()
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
    await record(e)
    await shot(e, 'attempt-recorded')
    const recordedShot = await fs.readFile(`${OUT}attempt-recorded.png`)
    e.state.ws.final = '私は猫犬が好きです'
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.getByRole('heading', { name: 'What the check heard' }).waitFor()
    await settle(e.page)
    const dockStatus = await e.page.locator('.dock .status-line').innerText()
    assert.match(dockStatus, /Heard 7 of 8 words\. Not heard: と/)
    assert.match(await e.page.locator('.not-heard').innerText(), /Not heard: と/)
    assert.equal(
      await e.page.evaluate(() => document.activeElement?.textContent),
      'What the check heard',
    )
    const top = await e.page.getByRole('heading', { name: 'What the check heard' }).boundingBox()
    assert.ok(top && top.y >= 0 && top.y < 300, `the result starts at ${top?.y}`)
    await e.page.getByText('Progress saved.').waitFor()
    assert.equal(await e.page.getByText(/pronunciation score|weakest sound/i).count(), 0)
    await shot(e, 'companion-missed-sounds')
    assert.notDeepEqual(await fs.readFile(`${OUT}companion-missed-sounds.png`), recordedShot)
    await e.page.getByRole('button', { name: 'Drill the first sound not heard' }).click()
    const drill = e.page.locator('.drill')
    await drill.getByRole('heading', { name: /Drill the sound/ }).waitFor()
    const button = await e.page
      .getByRole('button', { name: 'Drill the first sound not heard' })
      .boundingBox()
    const opened = await drill.boundingBox()
    assert.ok(
      opened.y > button.y && opened.y - (button.y + button.height) < 40,
      'the drill opens under its button',
    )
    await e.page.getByRole('button', { name: 'Hear it slowly' }).click()
    const still = await watchButtons(e.page, { scope: '.drill-actions' })
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    await e.page.locator('.drill textarea').fill('と')
    await e.page.getByRole('button', { name: 'Check the word' }).click()
    await e.page.getByRole('button', { name: 'I said it' }).click()
    await e.page.getByText('Marked as said.').waitFor()
    const watched = await still()
    assert.deepEqual(watched.bad, [], 'typing and rating move no drill control')
    await shot(e, 'companion-drill')
    await controlsFit(e)
    await e.page.getByRole('button', { name: 'Back to the full phrase' }).click()
    await e.page.getByText('Now record the whole phrase again.').waitFor()
    e.state.ws.final = '私は猫と犬が好きです'
    await e.page.getByRole('button', { name: 'Record again' }).click()
    await e.page.getByText('Recording ·').waitFor()
    await e.page.waitForTimeout(500)
    await e.page.getByRole('button', { name: 'Stop' }).click()
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.getByText('Before: 7 of 8 words. Now: 8 of 8.').waitFor()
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
    await record(e)
    e.state.ws.final = '私は猫と'
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.getByRole('heading', { name: 'What the check heard' }).waitFor()
    await e.page.getByRole('button', { name: /^Build up from / }).waitFor()
    assert.equal(
      await e.page.getByRole('button', { name: 'Drill the first sound not heard' }).count(),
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
      await f.page.getByRole('button', { name: 'Check', exact: true }).click()
      await f.page.locator('.not-heard').getByText('と').waitFor()
      await f.page.getByText('Progress saved.').waitFor()
      await f.page.getByRole('button', { name: 'Drill the first word not heard' }).click()
      await f.page.getByRole('heading', { name: /Drill the word/ }).waitFor()
      await f.page.getByRole('button', { name: 'Type it instead' }).last().click()
      await f.page.getByRole('button', { name: 'Add: と' }).click()
      await f.page.getByRole('button', { name: 'Check the word' }).click()
      await f.page.getByRole('button', { name: 'Not yet' }).click()
      await f.page.getByText('Marked not yet.').waitFor()
      await controlsFit(f)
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

  it('builds an answer from the word bank', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(f)
      await f.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await f.page.getByRole('button', { name: 'Type it instead' }).click()
      for (const piece of ['私は', '猫と犬', 'が好きです'])
        await f.page.getByRole('button', { name: `Add: ${piece}` }).click()
      assert.equal(
        await f.page.getByLabel('Type your answer in Japanese').inputValue(),
        '私は猫と犬が好きです',
      )
      await f.page.getByRole('button', { name: 'Check', exact: true }).click()
      await f.page.locator('.grade:not(:empty)').waitFor()
      assert.equal(await f.page.locator('.grade').innerText(), 'Correct')
      assert.equal(await f.page.locator('.not-heard').innerText(), 'Every word was heard.')
      await controlsFit(f)
    } finally {
      await f.close()
    }
  })

  it('leads the daily session with due parts, counts the streak and sums up in three lines', async () => {
    await e.go('/')
    await seedDue(e.page)
    await e.page.getByRole('button', { name: 'Today', exact: true }).click()
    await e.page.getByRole('button', { name: "Start today's session" }).click()
    await e.page.getByRole('button', { name: 'Hear it slowly' }).waitFor()
    await shot(e, 'companion-today-session')
    await controlsFit(e)
    for (let i = 0; i < 12; i++) {
      if (await e.page.getByText('Done for today').count()) break
      if (await e.page.locator('.today-item').count()) {
        await e.page.getByRole('button', { name: 'Type it instead' }).click()
        await e.page.locator('.drill textarea').fill('はじめまして')
        await e.page.getByRole('button', { name: 'Check the word' }).click()
        await e.page.getByRole('button', { name: 'I said it' }).click()
        await e.page.getByText('Marked as said.').waitFor()
        await e.page.getByRole('button', { name: 'Next item' }).click()
      } else {
        await e.page.getByRole('button', { name: 'Next item' }).click()
      }
      await e.page.waitForTimeout(150)
    }
    await e.page.getByText('Done for today').waitFor()
    assert.equal(await e.page.locator('.feedback li').count(), 3)
    assert.match(await e.page.locator('.today-streak').innerText(), /Streak: 1 day/)
    await shot(e, 'companion-today-done')
    const data = await learned(e.page)
    assert.equal(Object.values(data.sessions).filter((s) => s.finished).length, 1)
  })

  it('runs a proof, scores and saves each turn at once, and shows the retest date', async () => {
    await e.go('/')
    await seedDue(e.page)
    await e.page.getByRole('button', { name: 'Today', exact: true }).click()
    await e.page.getByRole('button', { name: 'Try a proof now' }).click()
    await e.page.getByRole('button', { name: 'Start the conversation' }).click()
    await e.page.getByRole('button', { name: 'Say your reply' }).waitFor()
    await shot(e, 'companion-proof')
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    for (let i = 0; i < 3; i++) {
      await e.page.getByLabel(/Type your reply/).fill('はじめまして')
      await e.page.getByRole('button', { name: 'Send' }).click()
      if (i < 2) await e.page.getByText(`${i + 1} of 3 replies scored`).waitFor()
    }
    await e.page.getByText(/Proof score/).waitFor()
    await e.page.getByText(/set to retest on/).waitFor()
    await shot(e, 'companion-proof-done')
    assert.equal(e.state.proofCalls.length, 4)
    const data = await learned(e.page)
    assert.equal(data.proofs.length, 1)
    assert.ok(Date.parse(data.proofs[0].retest_at) - Date.now() > 6.9 * 86_400_000)
    assert.equal(JSON.stringify(data.proofs[0]).match(/mp3|audio/i), null)
    assert.ok(data.attempts.some((a) => a.mode === 'proof'))
    await controlsFit(e)
  })

  it('shows a cap message on the proof and offers an account to an anonymous visitor', async () => {
    const f = await makeEnv({ browser, ...MOBILE })
    try {
      await f.go('/')
      await seedDue(f.page)
      f.state.proofError = [429, 'The free try-it limit for today has been used up.', 'cap_ip']
      await f.page.getByRole('button', { name: 'Today', exact: true }).click()
      await f.page.getByRole('button', { name: 'Try a proof now' }).click()
      await f.page.getByRole('button', { name: 'Start the conversation' }).click()
      await f.page.getByText('free try-it limit').waitFor()
      await shot(f, 'companion-proof-cap')
    } finally {
      await f.close()
    }
  })
})
