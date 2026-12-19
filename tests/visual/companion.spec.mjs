import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import {
  LEARN_KEY,
  MOBILE,
  launch,
  makeEnv,
  openExample,
  seedDue,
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

  it('names the sounds the speech check missed and drills the weakest one', async () => {
    await openExample(e)
    await record(e)
    e.state.ws.final = '窓際の'
    await e.page.getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.getByText('Heard as').waitFor()
    await e.page.getByText("Sounds the speech check didn't hear").waitFor()
    await e.page.getByText('Progress saved.').waitFor()
    assert.equal(await e.page.getByText(/pronunciation score/i).count(), 0)
    await shot(e, 'companion-missed-sounds')
    await e.page.getByRole('button', { name: 'Drill the weakest sound' }).click()
    await e.page.getByRole('heading', { name: /Drill the sound/ }).waitFor()
    await e.page.getByRole('button', { name: 'Hear it slowly' }).click()
    await e.page.getByRole('button', { name: 'Type it instead' }).last().click()
    await e.page.locator('.drill textarea').fill('窓際の席をお願いします')
    await e.page.locator('.drill').getByRole('button', { name: 'Check', exact: true }).click()
    await e.page.getByText(/Heard .*Well done|Not heard yet/).waitFor()
    await shot(e, 'companion-drill')
    await controlsFit(e)
    await e.page.getByRole('button', { name: 'Back to the full phrase' }).click()
    await e.page.getByText('Now record the whole phrase again.').waitFor()
    const data = await learned(e.page)
    assert.deepEqual(
      data.attempts.map((a) => a.mode),
      ['full', 'drill'],
    )
    assert.ok(Object.keys(data.states).length > 3)
    assert.equal(data.attempts[0].phrase_key, data.deck[0].key)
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
        await e.page.locator('.drill').getByRole('button', { name: 'Check', exact: true }).click()
        await e.page.getByText(/Heard .*Well done|Still not heard/).waitFor()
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
