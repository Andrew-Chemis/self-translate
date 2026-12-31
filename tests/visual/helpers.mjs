import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { localDay } from '../../shared/dates.ts'
import { partsOfPhrase } from '../../shared/parts.ts'
import { weekStart as weekStartOf } from '../../shared/proof.ts'
import { build } from '../fixtures/phrases.ts'
import { MEANT_ENGLISH } from '../fixtures/spoken.ts'
import { STARTED_KEY } from '../../src/lib/visitor.ts'
import { launch, makeEnv, settle } from './mocks.mjs'

/** Screenshots go to an ignored folder; the geometric assertions are the gate. */
export const OUT = fileURLToPath(new URL('./out/', import.meta.url))
mkdirSync(OUT, { recursive: true })

export const MOBILE = { w: 390, h: 844, scheme: 'dark' }
export const DESKTOP = { w: 1280, h: 800, scheme: 'dark' }

export { launch, makeEnv, settle }

export async function shot(e, name) {
  await e.page.screenshot({ path: `${OUT}${name}.png` })
}

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Opens the page as a first visit does: undoes the "has used the app" mark the environment sets. */
export async function openLanding(e, path = '/') {
  await e.page.addInitScript((key) => {
    try {
      if (!sessionStorage.getItem('landing-opened')) localStorage.removeItem(key)
      sessionStorage.setItem('landing-opened', '1')
    } catch {
      // about:blank has no storage
    }
  }, STARTED_KEY)
  await e.go(path)
  await e.page.waitForSelector('.landing')
}

/** Opens the first sample example and waits for the card. */
export async function openExample(e, index = 0) {
  await e.go('/')
  await e.page.locator('.example-btn').nth(index).click()
  await e.page.waitForSelector('.phrase .result .playbar')
  await settle(e.page) // the scroll to the top of the card settles
}

/** Opens Speak in the Try it in <Language> direction. */
export async function openTarget(e, language = 'Japanese') {
  await e.go('/')
  // A signed-in learner with something due is taken to Today unless they have moved.
  await e.page.getByRole('button', { name: 'Speak', exact: true }).click()
  if (language !== 'Japanese')
    await e.page.getByRole('radio', { name: language, exact: true }).click()
  await e.page.getByRole('radio', { name: `Try it in ${language}` }).click()
  await e.page.getByRole('button', { name: `Speak ${language}` }).waitFor()
}

/** Types a sentence in the target language and waits for the confirm screen. */
export async function openConfirm(e, language = 'Japanese', text = '水をください') {
  await openTarget(e, language)
  await e.page.locator('.practice textarea').fill(text)
  await e.page.getByRole('button', { name: 'Show the meaning' }).click()
  await e.page.getByText('Is that what you meant to say?').waitFor()
  await settle(e.page)
}

/** Answers No, says what was meant and waits for the comparison and the card. */
export async function openCompare(e, language = 'Japanese', text = '水をください') {
  await openConfirm(e, language, text)
  await e.page.getByRole('button', { name: 'No, I meant something else' }).click()
  await e.page.getByLabel('What did you mean? (in English)').fill(MEANT_ENGLISH)
  await e.page.getByRole('button', { name: 'Show me how to say it' }).click()
  await e.page.waitForSelector('.compare')
  await e.page.waitForSelector('.phrase .result')
  await settle(e.page)
}

/** The things that must not move while a sentence plays or Build up runs. */
export async function stableBoxes(e) {
  const speed = '.playbar [role=radio]'
  return {
    buildUp: await e.rect('.buildbtn'),
    normal: await e.rect(speed, 0),
    slow: await e.rect(speed, 1),
    yourTurn: await e.rect('.attempt h2'),
    sentence: await e.rect('.sentence'),
    mode: await e.rect('.mode-row [role=radio]', 1),
  }
}

/** Text of every visible control label that wraps onto a second line. Content rows (a phrase chunk, an example sentence) may wrap. */
export function wrappedButtons(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('button, [role=radio], [role=tab]')]
      .filter(
        (el) => el.getBoundingClientRect().width > 0 && !el.matches('.chunk-btn, .example-btn'),
      )
      .filter((el) => {
        const tops = new Set()
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim()) continue
          // Furigana sits above its base, and a tile's romaji below its text, on purpose.
          if (n.parentElement.closest('rt, .tile-romaji')) continue
          const range = document.createRange()
          range.selectNodeContents(n)
          for (const r of range.getClientRects()) if (r.width > 0) tops.add(Math.round(r.top / 4))
        }
        return tops.size > 1
      })
      .map((el) => (el.textContent || el.getAttribute('aria-label') || '').trim()),
  )
}

export const recordCount = (page) => page.locator('.record').count()

/** Layout shift not caused by a recent tap, accumulated since the page loaded. */
export const cls = (page) => page.evaluate(() => window.layoutShiftSum)

/** Collects a number from the page every `every` ms until `until()` is true in the page. */
export async function sampleUntil(page, expr, untilExpr, every = 80, max = 30000) {
  // Expressions run through page.evaluate(string), which the app's CSP does not govern;
  // `new Function` inside the page would need 'unsafe-eval'.
  const out = []
  const t0 = Date.now()
  for (;;) {
    out.push(await page.evaluate(expr))
    if ((await page.evaluate(untilExpr)) || Date.now() - t0 > max) return out
    await page.waitForTimeout(every)
  }
}

/**
 * Watches every visible control in `scope` on each animation frame until `stop()`. A control is a
 * button, radio or tab; `skip` leaves out content rows that may wrap by design and the footer, which
 * follows the content and moves with it. `stop()` returns the frames
 * whose boxes differ from the first, so a transition that moves or resizes any control fails
 * whatever the control is. Boxes are compared exactly: there is no tolerance.
 */
export async function watchButtons(page, { scope = 'body', skip = 'footer *' } = {}) {
  await page.evaluate(`(() => {
    const SCOPE = ${JSON.stringify(scope)}, SKIP = ${JSON.stringify(skip)}
    const snap = () => {
      const root = document.querySelector(SCOPE)
      if (!root) return []
      return [...root.querySelectorAll('button, [role=radio], [role=tab]')]
        .filter((el) => el.getBoundingClientRect().width > 0 && !(SKIP && el.matches(SKIP)))
        .map((el) => {
          const r = el.getBoundingClientRect()
          const fixed = el.closest('.dock, .actionbar, .tabbar, .top')
          const pos = getComputedStyle(fixed ?? el).position
          const dy = pos === 'fixed' || pos === 'sticky' ? 0 : scrollY
          const q = (n) => Math.round(n * 10) / 10
          const name = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)
          return { name, box: [q(r.x), q(r.y + dy), q(r.width), q(r.height)].join(',') }
        })
    }
    const base = snap()
    const w = (window.__buttonWatch = { base, frames: 0, bad: [], on: true })
    const tick = () => {
      if (!w.on) return
      w.frames++
      const now = snap()
      const diff = now.length !== base.length
        ? ['count ' + base.length + ' -> ' + now.length]
        : now.flatMap((s, i) =>
            s.box === base[i].box ? [] : [base[i].name + ' ' + base[i].box + ' -> ' + s.box],
          )
      if (diff.length && w.bad.length < 5) w.bad.push(diff.join('; '))
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })()`)
  return async () =>
    page.evaluate(`(() => {
      const w = window.__buttonWatch
      w.on = false
      return { controls: w.base.length, frames: w.frames, bad: w.bad }
    })()`)
}

export const LEARN_KEY = 'self-translate.learn.v1'

const proofTurnOf = (used, total) => {
  const ids = Array.from({ length: total }, (_, i) => `ja:w:${i}`)
  return {
    who: 'learner',
    text: 'x',
    match: null,
    used: ids.slice(0, used),
    missed: ids.slice(used),
  }
}

/** A visitor's saved progress: sentences in the deck and every one of their parts due, some failing often. */
export async function seedDue(
  page,
  {
    proofs = [],
    started = proofs.length > 0,
    finishedToday = false,
    sentences = ['Nice to meet you.'],
  } = {},
) {
  const phrases = sentences.map((english) => ({ english, ...build(english, 'ja') }))
  const past = new Date(Date.now() - 3_600_000).toISOString()
  const day = localDay(new Date(Date.now() - (finishedToday ? 0 : 3) * 86_400_000))
  const data = {
    parts: {},
    states: {},
    attempts: [],
    // The streak and the proof show only after a first session, here one a few days back.
    sessions:
      started || finishedToday
        ? { [day]: { day, planned: 1, done: 1, seconds: 60, finished: true } }
        : {},
    // `used` of `total` words, as the proof keeps them.
    proofs: proofs.map(({ used, total, daysAgo }) => ({
      lang: 'ja',
      week_start: weekStartOf(new Date(Date.now() - daysAgo * 86_400_000)),
      scenario: 'Meeting someone for the first time',
      turns: [proofTurnOf(used, total)],
      score: Math.round((100 * used) / total),
      retest_at: new Date(Date.now() - (daysAgo - 7) * 86_400_000).toISOString(),
      created_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    })),
    deck: phrases.map((b) => ({
      key: `own:${b.natural}`,
      lang: 'ja',
      english: b.english,
      translation: { natural: b.natural, literal: b.literal, gloss: b.gloss },
      timings: b.timings,
    })),
  }
  phrases
    .flatMap((b) => partsOfPhrase('ja', b))
    .forEach((p, i) => {
      const { position: _position, wordIndex: _wordIndex, ...part } = p
      data.parts[p.id] = part
      data.states[p.id] = {
        part_id: p.id,
        stability: 1,
        difficulty: 5,
        due_at: past,
        reps: 3,
        lapses: i % 3,
        state: 2,
        learning_steps: 0,
        scheduled_days: 1,
        last_review_at: past,
      }
    })
  // The app reads the due count when the page comes back into view, as after progress made in another tab.
  await page.evaluate(
    `localStorage.setItem(${JSON.stringify(LEARN_KEY)}, ${JSON.stringify(JSON.stringify(data))});
     document.dispatchEvent(new Event('visibilitychange'))`,
  )
}
