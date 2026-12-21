import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MOBILE, launch, makeEnv, openConfirm, openExample, watchButtons } from './helpers.mjs'
import { MEANT_ENGLISH } from '../fixtures/spoken.ts'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

/** Runs `drive` while every control in `scope` is watched; no control may move or resize. */
async function still(e, name, drive, opts) {
  const stop = await watchButtons(e.page, opts)
  await drive()
  const { controls, frames, bad } = await stop()
  assert.ok(controls >= 2, `${name}: found ${controls} controls`)
  assert.ok(frames >= 3, `${name}: watched ${frames} frames`)
  assert.deepEqual(bad, [], `${name}: a control moved or resized`)
}

const idle = (e) => e.page.waitForTimeout(250)

describe('every control keeps its box through its own state changes', { concurrency: true }, () => {
  it('Speak: level and shuffle, with every other control on the page watched', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await still(
        e,
        'Speak',
        async () => {
          for (const name of ['Everyday', 'Challenge', 'Beginner']) {
            await e.page.getByRole('radio', { name }).click()
            await idle(e)
          }
          await e.page.getByRole('button', { name: 'Shuffle' }).click()
          await idle(e)
        },
        // A sample row keeps its box (one clamped line each); only the words in it change.
        { skip: 'footer *' },
      )
    } finally {
      await e.close()
    }
  })

  it('example Learn: play and slow (Build up is watched in layout-buildup.spec.mjs)', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await still(e, 'example Learn', async () => {
        await e.page.getByRole('radio', { name: 'Normal' }).click()
        await e.page.waitForTimeout(1800)
        await e.page.getByRole('radio', { name: 'Slow' }).click()
        await e.page.waitForTimeout(2200)
      })
    } finally {
      await e.close()
    }
  })

  it('example Learn: writing switch, apart from the words it rewrites', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await still(
        e,
        'writing switch',
        async () => {
          for (const name of ['Kana', 'Romaji', 'Kanji']) {
            await e.page.getByRole('radio', { name }).click()
            await idle(e)
          }
        },
        { skip: 'footer *, .word-btn, .chunk-btn' },
      )
    } finally {
      await e.close()
    }
  })

  it('Say it: idle, recording, graded, try again', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
      await e.page.waitForSelector('.sayit .record')
      await still(e, 'Say it', async () => {
        e.state.ws.final = '私は猫と犬が好きです。'
        await e.page.locator('.sayit .record').click()
        await e.page.getByText('Listening ·').waitFor()
        await e.page.getByRole('button', { name: 'Stop recording' }).click()
        await e.page.locator('.grade:not(:empty)').waitFor({ timeout: 8000 })
        await idle(e)
      })
    } finally {
      await e.close()
    }
  })

  it('own sentence: Translate while it works', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.locator('.practice .record').waitFor()
      await e.page.locator('textarea').fill('A window seat, please.')
      e.state.phrasesDelay = 1200
      await still(
        e,
        'own sentence',
        async () => {
          await e.page.getByRole('button', { name: 'Translate to Japanese' }).click()
          await e.page.locator('.btn', { hasText: 'Translating' }).waitFor()
          await e.page.waitForTimeout(500)
        },
        { scope: '.practice' },
      )
    } finally {
      await e.close()
    }
  })

  it('confirm screen: Yes while the audio is made', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openConfirm(e)
      e.state.speechDelay = 1200
      await still(
        e,
        'confirm Yes',
        async () => {
          await e.page.getByRole('button', { name: "Yes, that's it" }).click()
          await e.page.getByText('Making the audio').waitFor()
          await e.page.waitForTimeout(500)
        },
        { scope: '.shell > main', skip: '.phrase *' },
      )
    } finally {
      await e.close()
    }
  })

  it('denied screen: Show me how to say it while it works, then the comparison', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openConfirm(e)
      await e.page.getByRole('button', { name: 'No, I meant something else' }).click()
      await e.page.getByLabel('What did you mean? (in English)').fill(MEANT_ENGLISH)
      e.state.phrasesDelay = 1200
      // The comparison and the card are new content below the button.
      await still(
        e,
        'Show me how to say it',
        async () => {
          await e.page.getByRole('button', { name: 'Show me how to say it' }).click()
          await e.page.getByText('Finding how to say it').waitFor()
          await e.page.locator('.compare').waitFor()
          await idle(e)
        },
        { skip: 'footer *, .phrase *, .dock *, .compare *, .missing-line *' },
      )
      await e.page.waitForSelector('.phrase .result')
      await still(e, 'compare card', async () => {
        await e.page.getByRole('radio', { name: 'Slow' }).click()
        await e.page.waitForTimeout(2200)
      })
    } finally {
      await e.close()
    }
  })

  it('Learn Your turn: record, Compare, Check', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await openExample(e)
      await e.page.getByRole('button', { name: 'Record yourself' }).click()
      await e.page.getByText('Recording ·').waitFor()
      await e.page.waitForTimeout(800)
      await e.page.getByRole('button', { name: 'Stop' }).click()
      await e.page.getByRole('button', { name: 'Compare' }).waitFor()
      e.state.transcribeUrlDelay = 1200
      // The result block is new content below the bar; its controls are skipped, every other one is watched.
      await still(
        e,
        'Your turn',
        async () => {
          await e.page.getByRole('button', { name: 'Compare' }).click()
          await e.page.getByText('Playing the target').waitFor()
          await e.page.waitForFunction(
            () =>
              document.querySelector('.dock .status-line').textContent ===
              'Recorded. Compare it, or check it.',
          )
          await e.page.getByRole('button', { name: 'Check', exact: true }).click()
          await e.page.getByText('Checking what you said').waitFor()
          await e.page.getByText('Heard as').waitFor()
        },
        { skip: 'footer *, .check-result *' },
      )
    } finally {
      await e.close()
    }
  })

  it('History: Play on a row', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'History', exact: true }).click()
      await e.page.locator('.row-card').first().waitFor()
      await still(e, 'History play', async () => {
        await e.page.getByRole('button', { name: 'Play' }).first().click()
        await e.page.waitForTimeout(2200)
      })
    } finally {
      await e.close()
    }
  })

  it('Review: Say it typed, Check while it works, graded', async () => {
    const e = await makeEnv({ browser, ...MOBILE, signedIn: true })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: "Start today's session" }).click()
      await e.page.locator('.phrase .sayit').waitFor()
      await e.page.getByRole('button', { name: 'Type it instead' }).click()
      await e.page.getByLabel(/Type your answer/).fill('xyz')
      e.state.checkDelay = 800
      e.state.checkResult = { back_translation: 'Hello.', verdict: 'off', note: '' }
      // The result block is new content below the controls; its own buttons are watched in companion.spec.mjs.
      await still(
        e,
        'Review check',
        async () => {
          await e.page.getByRole('button', { name: 'Check', exact: true }).click()
          await e.page.waitForTimeout(500)
          await e.page.locator('.grade:not(:empty)').waitFor()
          await idle(e)
        },
        { skip: 'footer *, .heard *' },
      )
    } finally {
      await e.close()
    }
  })
})
