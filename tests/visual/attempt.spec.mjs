import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MOBILE, launch, makeEnv, openExample, shot, wrappedButtons } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const buttons = ['Record again', 'Compare', 'Say it']
const RECORDED = 'Recorded. Compare it, then Say it.'

async function boxes(e) {
  return e.page.evaluate(() =>
    [...document.querySelectorAll('.attempt-actions .btn')].map((b) => {
      const r = b.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10)
    }),
  )
}

async function record(e) {
  await e.page.getByRole('button', { name: 'Record yourself' }).click()
  await e.page.getByText('Recording ·').waitFor()
  await e.page.waitForTimeout(800)
  await e.page.getByRole('button', { name: 'Stop' }).click()
  await e.page.getByRole('button', { name: 'Compare' }).waitFor()
}

for (const size of [MOBILE, { ...MOBILE, w: 320, h: 640 }]) {
  describe(`Your turn at ${size.w}x${size.h}`, () => {
    let e
    before(async () => {
      e = await makeEnv({ browser, ...size })
      await openExample(e)
      await record(e)
    })
    after(async () => e.close())

    const status = () => e.page.locator('.dock .status-line').innerText()

    it('lays the three buttons in one row inside the dock, at 44 px', async () => {
      const dock = await e.rect('.dock')
      const found = await boxes(e)
      assert.equal(found.length, 3)
      assert.deepEqual(
        await e.page
          .locator('.attempt-actions .btn')
          .evaluateAll((els) => els.map((b) => b.textContent.trim())),
        buttons,
      )
      for (const [x, y, w, h] of found) {
        assert.equal(y, found[0][1], 'one row')
        assert.ok(h >= 44 && w >= 44)
        assert.ok(x >= dock.x && x + w <= dock.x + dock.w && y + h <= dock.y + dock.h)
      }
      assert.equal(new Set(found.map((b) => b[2])).size, 1, 'equal columns')
      assert.deepEqual(await wrappedButtons(e.page), [])
      if (size.w === MOBILE.w) await shot(e, 'attempt-recorded')
    })

    it('plays the recording, then the target, and keeps every box still', async () => {
      const rest = await boxes(e)
      await e.page.evaluate(() => {
        window.played = []
        window.seen = []
        const line = document.querySelector('.dock .status-line')
        const boxesNow = () =>
          [...document.querySelectorAll('.attempt-actions .btn')].map((b) => {
            const r = b.getBoundingClientRect()
            return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10)
          })
        window.during = {}
        new MutationObserver(() => {
          window.seen.push(line.textContent)
          window.during[line.textContent] = boxesNow()
        }).observe(line, {
          childList: true,
          characterData: true,
          subtree: true,
        })
        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function () {
          if (this.src.startsWith('blob:')) window.played.push(this.src)
          return play.call(this)
        }
      })
      await e.page.getByRole('button', { name: 'Compare' }).click()
      await e.page.getByText('Playing your recording').waitFor()
      assert.deepEqual(await boxes(e), rest, 'unchanged while your recording plays')
      assert.equal(
        await e.page.getByRole('button', { name: 'Compare' }).getAttribute('aria-pressed'),
        'true',
      )
      if (size.w === MOBILE.w) await shot(e, 'attempt-comparing')
      // The target clip is short, so its moment is recorded in the page, not caught from outside.
      await e.page.waitForFunction(() => window.during['Playing the target'])
      assert.deepEqual(
        await e.page.evaluate(() => window.during['Playing the target']),
        rest,
        'unchanged while the target plays',
      )
      await e.page.waitForFunction(() => window.seen.length >= 3)
      await e.page.waitForFunction(
        (text) => document.querySelector('.dock .status-line').textContent === text,
        RECORDED,
      )
      const seen = await e.page.evaluate(() => window.seen.filter(Boolean))
      assert.deepEqual(seen, ['Playing your recording', 'Playing the target', RECORDED])
      const played = await e.page.evaluate(() => window.played)
      assert.equal(played.length, 2, 'the recording and the target each played once')
      assert.notEqual(played[0], played[1])
      assert.deepEqual(await boxes(e), rest, 'unchanged after')
      assert.equal(await e.page.locator('[role=alert]').count(), 0)
    })

    it('stops when Compare is tapped again', async () => {
      await e.page.getByRole('button', { name: 'Compare' }).click()
      await e.page.getByText('Playing your recording').waitFor()
      await e.page.getByRole('button', { name: 'Compare' }).click()
      await e.page.waitForFunction(
        (text) => document.querySelector('.dock .status-line').textContent === text,
        RECORDED,
      )
      await e.page.waitForTimeout(400)
      assert.equal(await status(), RECORDED)
    })

    it('goes on to Say it, with the answer hidden', async () => {
      await e.page.getByRole('button', { name: 'Say it from memory' }).click()
      await e.page.locator('.sayit .record').waitFor()
      assert.equal(await e.page.locator('.sentence').count(), 0)
    })
  })
}

describe('Your turn with no microphone at 390x844', () => {
  it('says so on one line in the dock, until the next tap', async () => {
    const e = await makeEnv({ browser, ...MOBILE, mic: 'denied' })
    try {
      await openExample(e)
      await e.page.getByRole('button', { name: 'Record yourself' }).click()
      const line = e.page.locator('.dock .status-line')
      await line.getByText('Microphone blocked. Choose Say it to type.').waitFor()
      const lines = await line.evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
      })
      assert.equal(lines, 1)
      assert.equal(await e.page.locator('.attempt [role=alert]').count(), 0)
      await shot(e, 'attempt-no-mic')
    } finally {
      await e.close()
    }
  })
})
