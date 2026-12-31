// Loop reachability: a visitor with no microphone and no account can walk the companion loop on a
// phone, from a sample phrase to a miss, the drill, Today with the missed word due, and the proof.
// After every action the element that answers it must sit inside the 390x844 viewport and not under
// the fixed bars, with no scrolling by the test. The taps are counted and the walk fails above TAP_CEILING.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { LEARN_KEY, MOBILE, launch, makeEnv, settle, shot } from './helpers.mjs'

/**
 * The most taps (a typed answer counts as one) the walk may take from the first screen to the
 * started proof. Today it takes 10 with the word bank and 9 typed; the ceiling leaves two taps of
 * slack, so an extra confirmation or a tab detour fails here before a visitor gives up.
 */
export const TAP_CEILING = 12

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

/** Whether the element's whole box is inside the viewport and the thing at its centre is the element or part of it. */
async function visibleInViewport(locator) {
  const first = locator.first()
  await first.waitFor({ state: 'visible' })
  await settle(first.page())
  return first.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20))
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      covered: !(hit && (el === hit || el.contains(hit) || hit.contains(el))),
      by: hit ? `${hit.tagName}.${hit.className}` : 'nothing',
    }
  })
}

/** Walks the loop; returns the taps used and a line per step. */
async function walk(e, { answer }) {
  const { page } = e
  const log = []
  let taps = 0
  const tap = async (locator) => {
    taps++
    await locator.click()
  }
  const expectIn = async (what, locator) => {
    const v = await visibleInViewport(locator)
    log.push(`${taps} taps: ${what} at ${v.top}-${v.bottom}`)
    assert.ok(
      v.inside,
      `${what} is not inside the 390x844 viewport after ${taps} taps (${v.top}-${v.bottom})`,
    )
    assert.ok(!v.covered, `${what} is covered by ${v.by} after ${taps} taps`)
  }

  // A wrong answer: right words in the wrong place would otherwise be accepted by the mock check.
  e.state.checkResult = { back_translation: 'I like cats, dogs.', verdict: 'close', note: '' }
  await page.clock.install()
  await e.go('/')
  await tap(page.locator('.example-btn').first())
  await expectIn('the phrase card', page.locator('.phrase .playbar'))

  await tap(page.getByRole('radio', { name: 'Say it in Japanese' }))
  await expectIn(
    'the Say it answer controls',
    page.getByRole('button', { name: 'Type it instead' }),
  )

  await tap(page.getByRole('button', { name: 'Type it instead' }))
  await expectIn('the answer box', page.getByLabel('Type your answer in Japanese'))

  taps += await answer(page)
  await tap(page.getByRole('button', { name: 'Check', exact: true }))
  await expectIn('the Not heard line', page.locator('.not-heard'))
  assert.match(await page.locator('.not-heard').innerText(), /^Not (heard|typed|placed): /)

  await tap(page.getByRole('button', { name: /^Drill the first missed (word|sound)$/ }))
  await expectIn('the drill', page.locator('.drill').getByRole('heading', { name: /^Drill / }))

  // The missed word comes back when its spaced-repetition time arrives, a minute or so after the miss;
  // the page clock moves there, as the learner's time in the drill would.
  const { missed, dueAt, surface } = await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}')
    const id = data.attempts.at(-1).missed_part_ids[0]
    return { missed: id, dueAt: data.states[id].due_at, surface: data.parts[id].surface }
  }, LEARN_KEY)
  assert.ok(missed, 'the miss was saved as a part to review')
  await page.clock.fastForward(
    Math.max(0, Date.parse(dueAt) - (await page.evaluate(() => Date.now()))) + 1000,
  )
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await tap(page.getByRole('button', { name: 'Today', exact: true }))
  await expectIn('the due item on Today', page.getByRole('button', { name: 'Practice again' }))
  assert.match(
    await page.locator('.feedback').innerText(),
    new RegExp(`Still to learn:.*${surface}`),
  )

  await tap(page.getByRole('button', { name: 'Take the proof' }).first())
  await expectIn('the proof', page.getByRole('heading', { name: /^Proof: / }))

  await tap(page.getByRole('button', { name: 'Take the proof' }))
  await expectIn('the partner line', page.locator('.partner-line .target'))
  await expectIn('the reply button', page.getByRole('button', { name: 'Say your reply' }))
  return { taps, log }
}

describe('the companion loop with no microphone and no account', () => {
  for (const [mic, name, answer] of [
    [
      'denied',
      'typed answer, microphone refused',
      async (page) => {
        await page
          .getByLabel('Type your answer in Japanese')
          .fill('watashi wa neko inu ga suki desu')
        return 1
      },
    ],
    [
      'absent',
      'word bank, no media devices',
      async (page) => {
        await page
          .getByRole('button', { name: /^Add: / })
          .first()
          .click()
        return 1
      },
    ],
  ]) {
    it(`reaches the proof in at most ${TAP_CEILING} taps: ${name}`, async () => {
      const e = await makeEnv({ browser, ...MOBILE, mic, firstVisit: true })
      try {
        const { taps, log } = await walk(e, { answer })
        // With no microphone, refused or absent, typing becomes the main action of the proof.
        const typeIt = e.page
          .locator('.proof-actions')
          .getByRole('button', { name: /^(Type it instead|Say it aloud)$/ })
        if (mic === 'denied') await e.page.getByRole('button', { name: 'Say your reply' }).click()
        else assert.match(await typeIt.getAttribute('class'), /primary/)
        await e.page.getByText('No microphone to use here, so type your replies.').waitFor()
        console.log(`loop (${name}): ${taps} taps\n  ${log.join('\n  ')}`)
        await shot(e, `loop-proof-${mic}`)
        assert.ok(taps <= TAP_CEILING, `the loop took ${taps} taps, the ceiling is ${TAP_CEILING}`)
        assert.deepEqual(e.state.unhandled, [])
      } finally {
        await e.close()
      }
    })
  }
})
