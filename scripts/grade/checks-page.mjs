// Page-side checks for the AI grader scan. The fetch tier needs no browser. The browser tier drives
// the app with the pre-installed Playwright library: against the built dist with the mock layer
// (local, or a dry run on a localhost URL), or against a real URL with no mocks (live).
import { gzipSync } from 'node:zlib'
import { rec, checkHtmlMeta } from './checks-repo.mjs'
import { limited, openEnv, timed } from './env.mjs'
import { isCapCode } from '../lib/http.mjs'
import {
  afterExample,
  emptyStates,
  gracefulFailure,
  hostileInput,
  secondFetchTier,
  spanishLang,
  thumbReach,
} from './checks-second-page.mjs'

export const BROWSER_IDS = [
  'A2',
  'A4',
  'A5',
  'C1',
  'C2',
  'C3',
  'C4',
  'C6',
  'C7',
  'D2',
  'E1',
  'E2',
  'E4',
  'E5',
  'H1',
  'H6',
  'H7',
  'H8',
  'H9',
  'H14',
  'H15',
]

/** What a live run may spend: cached examples, typed translates and typed checks (about 1 cent); the worked pairs are cached examples. */
export function makeBudget({ voice = false, withVoicePath = voice } = {}) {
  const max = { example: withVoicePath ? 3 : 2, translate: 1, check: 1, repeat: 2, worked: 2 }
  const used = { example: 0, translate: 0, check: 0, repeat: 0, worked: 0 }
  return {
    used,
    max,
    spend(kind) {
      if (used[kind] >= max[kind])
        throw new Error(`spend budget for ${kind} is used up (${max[kind]})`)
      used[kind]++
    },
  }
}

export const isLocalUrl = (url) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)

const skipAll = (ids, why) => ids.map((id) => rec(id, 'SKIP', '', '', why))
const failed = (ids, err) =>
  ids.map((id) => rec(id, 'FAIL', '', '', String(err?.message ?? err).split('\n')[0]))

const STEP_RETRY_WAITS_MS = [10_000, 20_000, 30_000]
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Runs one step; a throw becomes FAIL records for the ids it owns, so one bad step never hides the rest.
 * A step that a 429 stopped is not a failure of the app: a usage cap makes it SKIP, and a per-minute
 * limit waits and runs it again, up to three times, giving back the spend of the failed attempt.
 */
async function step(ids, deadline, fn, budget = null) {
  if (deadline.over()) return skipAll(ids, 'time budget used up before this check')
  for (let attempt = 0; ; attempt++) {
    const mark = limited.length
    const spent = budget ? { ...budget.used } : null
    try {
      return await fn()
    } catch (err) {
      const seen = limited.slice(mark)
      if (seen.some(isCapCode))
        return skipAll(
          ids,
          `capped: a usage cap answered 429 (${seen.find(isCapCode)}); rerun later`,
        )
      const retry = seen.length > 0 && attempt < STEP_RETRY_WAITS_MS.length && !deadline.over()
      if (!retry) return failed(ids, err)
      await sleep(STEP_RETRY_WAITS_MS[attempt])
      if (budget) Object.assign(budget.used, spent)
    }
  }
}

export function makeDeadline(softMs, hardMs) {
  const t0 = Date.now()
  return { t0, over: () => Date.now() - t0 > softMs, hardMs, elapsed: () => Date.now() - t0 }
}

const NODE_FETCH = async (url, init) => {
  const t0 = Date.now()
  const res = await fetch(url, { ...init, redirect: 'follow', signal: AbortSignal.timeout(10000) })
  return { status: res.status, ms: Date.now() - t0, res }
}

const STATIC_TARGETS = ['/about.html']
const API_TARGETS = ['/api/health', '/api/costs']

/** C5: no 4xx or 5xx on the footer, About and API targets. `get(url)` returns a status. */
export async function checkTargets(base, get, extra = []) {
  const urls = [...new Set([...STATIC_TARGETS, ...API_TARGETS, ...extra])]
  const bad = []
  for (const u of urls) {
    const status = await get(base + u).catch(() => 0)
    if (status === 0 || status >= 400) bad.push(`${u} ${status || 'no answer'}`)
  }
  return rec(
    'C5',
    bad.length ? 'FAIL' : 'PASS',
    `${urls.length - bad.length}/${urls.length} ok`,
    'no 4xx or 5xx on footer targets, /about.html, /api/health and /api/costs',
    bad.join('; '),
  )
}

/** The fetch tier: A1, A3, E3, A6, B4 (absolute links) and, for a real host, C5. */
export async function fetchTier({ base, links, dryRun, deadline, readme = '', budget }) {
  const out = []
  const host = new URL(base)
  let html = ''
  out.push(
    ...(await step(['A1'], deadline, async () => {
      if (dryRun)
        return [
          rec('A1', 'SKIP', '', '', 'dry run on a local URL: https and timing are not meaningful'),
        ]
      const cold = await NODE_FETCH(base + '/')
      const warm = await NODE_FETCH(base + '/')
      html = await cold.res.text()
      const ok =
        cold.status === 200 &&
        warm.status === 200 &&
        host.protocol === 'https:' &&
        cold.ms < 5000 &&
        warm.ms < 5000
      return [
        rec(
          'A1',
          ok ? 'PASS' : 'FAIL',
          `cold ${cold.ms} ms, warm ${warm.ms} ms, status ${cold.status}`,
          '200, https, under 5 s (cold and warm)',
          ok ? '' : `protocol ${host.protocol}`,
        ),
      ]
    })),
  )
  out.push(
    ...(await step(['A3', 'E3'], deadline, async () => {
      if (!html) html = await (await NODE_FETCH(base + '/')).res.text()
      return checkHtmlMeta(html).map((r) =>
        Object.assign(r, { evidence: `served HTML: ${r.evidence || 'ok'}` }),
      )
    })),
  )
  out.push(
    dryRun
      ? rec('A6', 'SKIP', host.hostname, '', 'dry run on a local URL')
      : rec(
          'A6',
          host.hostname.endsWith('.amplify.app') ? 'PASS' : 'FAIL',
          host.hostname,
          'hostname ends in .amplify.app',
          '',
        ),
  )
  out.push(
    ...(await step(['B4'], deadline, async () => {
      if (dryRun)
        return [rec('B4', 'SKIP', '', '', 'dry run: absolute links are checked on a real live run')]
      const bad = []
      await Promise.all(
        links.map(async (u) => {
          const r = await NODE_FETCH(u, { method: 'HEAD' }).catch(() => null)
          const status = r && r.status === 405 ? (await NODE_FETCH(u)).status : r?.status
          if (!status || status >= 400) bad.push(`${u} ${status ?? 'no answer'}`)
        }),
      )
      return [
        rec(
          'B4',
          bad.length ? 'FAIL' : 'PASS',
          `${links.length - bad.length}/${links.length} absolute links ok`,
          '0 broken (HEAD on absolute links)',
          bad.join('; '),
        ),
      ]
    })),
  )
  out.push(
    ...(await step(['H13'], deadline, () =>
      secondFetchTier({ base, live: !dryRun, readme, budget }),
    )),
  )
  if (!dryRun)
    out.push(
      ...(await step(['C5'], deadline, async () => [
        await checkTargets(base, async (u) => (await NODE_FETCH(u)).status),
      ])),
    )
  return out
}

const TRANSCRIBE_HOST = /^transcribestreaming\.[a-z0-9-]+\.amazonaws\.com$/
const RESULT = '.phrase .result .playbar'

/** A2, A4, A5, C1, C4, C6, C7 and D2 from one pass: an example, a typed sentence, a typed Say it. */
async function coreLoop({ browser, mocks, base, budget, live }) {
  const e = await openEnv({ browser, mocks, base })
  try {
    const tag = live ? '' : 'mocked API: '
    const t0 = Date.now()
    await e.go('/')
    const gumAtLoad = await e.page.evaluate(() => window.gumCalls)
    const firstEnabled = await e.page.locator('.example-btn').first().isEnabled()
    const examples = await e.page.locator('.example-btn').count()
    let clicks = 0
    budget.spend('example')
    clicks++
    const exampleMs = await timed(async () => {
      await e.page.locator('.example-btn').first().click()
      await e.page.waitForSelector(RESULT)
    })
    const second = await afterExample(e, { tag })
    await e.page.getByRole('button', { name: '< Examples' }).click()
    await e.page.getByRole('button', { name: 'Say your own sentence' }).click()
    await e.page.locator('.slot-field').fill("Sorry I'm late, the bus didn't come.")
    budget.spend('translate')
    const translateMs = await timed(async () => {
      await e.page.getByRole('button', { name: /^Translate to Japanese/ }).click()
      await e.page.waitForSelector(RESULT)
    })
    await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await e.page.getByRole('button', { name: 'Type it instead' }).click()
    await e.page
      .getByLabel('Type your answer in Japanese')
      .fill('遅れてごめんなさい、バスが来ませんでした。')
    budget.spend('check')
    const checkMs = await timed(async () => {
      await e.page.getByRole('button', { name: 'Check' }).click()
      await e.page.locator('.grade:not(:empty)').waitFor()
    })
    const total = Date.now() - t0
    const passwordFields = await e.page.locator('input[type=password]').count()
    const errors = e.log.filter((l) => /^(console\.error|pageerror)/.test(l))
    const host = new URL(base).host
    const foreign = [
      ...new Set(
        e.requests
          .map((u) => new URL(u))
          .filter((u) => u.host !== host && !TRANSCRIBE_HOST.test(u.hostname))
          .map((u) => u.host),
      ),
    ]
    const slowest = Math.max(exampleMs, translateMs, checkMs)
    return [
      ...second,
      rec(
        'A2',
        passwordFields === 0 ? 'PASS' : 'FAIL',
        `no sign-in needed; ${examples} examples`,
        'no auth wall',
        tag + (passwordFields ? 'a password field appeared' : ''),
      ),
      rec(
        'A4',
        errors.length === 0 ? 'PASS' : 'FAIL',
        `${errors.length} errors`,
        '0 console errors or page errors',
        errors.slice(0, 3).join(' | '),
      ),
      rec(
        'A5',
        gumAtLoad === 0 && firstEnabled ? 'PASS' : 'FAIL',
        `getUserMedia calls on load: ${gumAtLoad}; first example enabled: ${firstEnabled}`,
        'no permission prompt; the primary control is enabled',
        '',
      ),
      rec(
        'C1',
        total <= 30000 ? 'PASS' : 'FAIL',
        `${(total / 1000).toFixed(1)} s`,
        'typed loop in 30 s or less',
        `${tag}example ${exampleMs} ms, typed translate ${translateMs} ms, typed Say it ${checkMs} ms`,
      ),
      rec(
        'C4',
        clicks <= 3 ? 'PASS' : 'FAIL',
        `${clicks} click`,
        '3 or fewer clicks to the first result',
        '',
      ),
      rec('C6', examples >= 3 ? 'PASS' : 'FAIL', `${examples} example buttons`, '3 or more', ''),
      rec(
        'C7',
        slowest <= 10000 ? 'PASS' : 'FAIL',
        `${(slowest / 1000).toFixed(1)} s slowest result`,
        'a result in 10 s or less',
        `${tag}example ${exampleMs} ms, translate ${translateMs} ms, check ${checkMs} ms`,
      ),
      rec(
        'D2',
        foreign.length === 0 ? 'PASS' : 'FAIL',
        `${e.requests.length} requests`,
        'same origin, or transcribestreaming.*.amazonaws.com only',
        foreign.join(', '),
      ),
    ]
  } finally {
    await e.close()
  }
}

/** C2: getUserMedia rejects with NotFoundError; a visible message and a typed path remain. */
async function micMissing({ browser, mocks, base, budget }) {
  const e = await openEnv({ browser, mocks, base, mic: 'reject' })
  try {
    await e.go('/')
    budget.spend('example')
    await e.page.locator('.example-btn').first().click()
    await e.page.waitForSelector(RESULT)
    await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await e.page.locator('.sayit .record').click()
    const message = e.page.getByText('No microphone was found on this device.')
    await message.waitFor()
    const type = e.page.getByRole('button', { name: 'Type it instead' })
    const ok = (await message.isVisible()) && (await type.isEnabled())
    return [
      rec(
        'C2',
        ok ? 'PASS' : 'FAIL',
        'message shown, "Type it instead" enabled',
        'a visible message; "Type it instead" reachable',
        '',
      ),
    ]
  } finally {
    await e.close()
  }
}

/** C3: record, stop, and reach a terminal state in 20 s. Mocked socket locally, fake media live. */
async function voicePath({ browser, mocks, base, budget, live }) {
  const e = await openEnv({ browser, mocks, base, mic: 'fake' })
  try {
    await e.go('/')
    budget.spend('example')
    await e.page.locator('.example-btn').first().click()
    await e.page.waitForSelector(RESULT)
    await e.page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await e.page.locator('.sayit .record').click()
    await e.page.getByText('Listening ·').waitFor()
    await e.page.waitForTimeout(live ? 3000 : 500)
    const ms = await timed(async () => {
      await e.page.getByRole('button', { name: 'Stop recording' }).click()
      await e.page
        .locator('.grade:not(:empty), .sayit [role=alert]')
        .first()
        .waitFor({ timeout: 20000 })
    })
    return [
      rec(
        'C3',
        ms <= 20000 ? 'PASS' : 'FAIL',
        `terminal state in ${(ms / 1000).toFixed(1)} s`,
        'reaches a terminal state within 20 s',
        live ? 'live: fake media, one presign' : 'mocked socket',
      ),
    ]
  } finally {
    await e.close()
  }
}

const NAME_RULES = new Set([
  'image-alt',
  'button-name',
  'link-name',
  'label',
  'input-image-alt',
  'select-name',
  'aria-input-field-name',
  'aria-command-name',
  'aria-toggle-field-name',
  'aria-dialog-name',
  'frame-title',
  'role-img-alt',
  'svg-img-alt',
])

/** E1, E4, E5: axe (wcag 2.1 A and AA, best practice, AAA contrast) over the states in both schemes at 390 and 1280. */
async function accessibility({ browser, mocks, base, live }) {
  const { COMBOS, STATES, axeAvailable, describeViolation, scanCombos, setCombo } =
    await import('../../tests/visual/axe.mjs')
  if (!axeAvailable) return skipAll(['E1', 'E4', 'E5'], 'axe-core is not installed')
  const states = STATES.filter(([, , spends]) => !(live && spends))
  const found = []
  // Two pages scan half the states each; a state is opened once and scanned in all four combos.
  const halves = [states.filter((_, i) => i % 2 === 0), states.filter((_, i) => i % 2 === 1)]
  await Promise.all(
    halves.map(async (half, i) => {
      // A fresh page per state: states mutate the mock session (signed in, emptied rows).
      for (const [name, open] of half) {
        const e = await openEnv({ browser, mocks, base, scheme: 'light' })
        try {
          await setCombo(e.page, COMBOS[0])
          await open(e)
          for (const { where, v } of await scanCombos(e.page))
            found.push({ where: `${name} ${where}`, v })
        } finally {
          await e.close()
        }
      }
      if (i === 0) {
        const e = await openEnv({ browser, mocks, base, scheme: 'light' })
        try {
          await setCombo(e.page, COMBOS[0])
          await e.page.goto(`${base}/about.html`)
          for (const { where, v } of await scanCombos(e.page))
            found.push({ where: `about ${where}`, v })
        } finally {
          await e.close()
        }
      }
    }),
  )
  const scope = `${states.length + 1} states x 4 (scheme x width)${live ? '; example states skipped on a live run to save spend' : ''}`
  const text = (list) =>
    list
      .map(({ where, v }) => `${where}: ${describeViolation(v)}`)
      .slice(0, 4)
      .join(' | ')
  const names = found.filter(({ v }) => NAME_RULES.has(v.id))
  const contrast = found.filter(({ v }) => v.id.startsWith('color-contrast'))
  return [
    rec(
      'E1',
      found.length ? 'FAIL' : 'PASS',
      `${found.length} axe violations`,
      '0 violations (wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice)',
      found.length ? text(found) : scope,
    ),
    rec(
      'E4',
      names.length ? 'FAIL' : 'PASS',
      `${names.length} unnamed images or controls`,
      'every image has alt text and every control a name',
      names.length ? text(names) : scope,
    ),
    rec(
      'E5',
      contrast.length ? 'FAIL' : 'PASS',
      `${contrast.length} contrast failures`,
      'colour contrast meets AAA (7:1 body, 4.5:1 large)',
      contrast.length ? text(contrast) : scope,
    ),
  ]
}

/** E2: LCP, CLS and JS transfer at 4x CPU throttle. Only a live run gates. */
async function performance({ browser, mocks, base, live }) {
  const e = await openEnv({ browser, mocks, base })
  try {
    const cdp = await e.ctx.newCDPSession(e.page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await e.page.addInitScript(() => {
      window.lcpMs = 0
      new PerformanceObserver((l) => {
        for (const x of l.getEntries()) window.lcpMs = x.startTime
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      window.clsSum = 0
      new PerformanceObserver((l) => {
        for (const x of l.getEntries()) if (!x.hadRecentInput) window.clsSum += x.value
      }).observe({ type: 'layout-shift', buffered: true })
    })
    let jsBytes = 0
    const pending = []
    e.page.on('response', (res) => {
      if (res.request().resourceType() === 'script')
        pending.push(
          res
            .body()
            .then((b) => (jsBytes += gzipSync(b).length))
            .catch(() => {}),
        )
    })
    await e.go('/')
    await e.page.waitForTimeout(500)
    await Promise.all(pending)
    const { lcp, cls } = await e.page.evaluate(() => ({ lcp: window.lcpMs, cls: window.clsSum }))
    const kb = jsBytes / 1024
    const ok = lcp < 2500 && cls < 0.1 && kb < 200
    const value = `LCP ${Math.round(lcp)} ms, CLS ${cls.toFixed(3)}, JS ${kb.toFixed(0)} KB gzip`
    const threshold = 'LCP under 2.5 s, CLS under 0.1, JS under 200 KB gzip, at 4x CPU throttle'
    return [
      live
        ? rec('E2', ok ? 'PASS' : 'FAIL', value, threshold, '')
        : rec('E2', 'INFO', value, threshold, 'local run against mocks; only the live run gates'),
    ]
  } finally {
    await e.close()
  }
}

/** C5 inside the browser, so the mock layer answers the API targets in a local or dry run. */
async function targetsInPage({ browser, mocks, base }) {
  const e = await openEnv({ browser, mocks, base })
  try {
    await e.go('/')
    const hrefs = await e.page.$$eval('a[href^="/"]', (as) => as.map((a) => a.getAttribute('href')))
    return [
      await checkTargets(
        base,
        (u) => e.page.evaluate(async (x) => (await fetch(x)).status, u),
        hrefs,
      ),
    ]
  } finally {
    await e.close()
  }
}

/** The browser tier. `playwright` is the module from tests/visual/playwright.mjs, or null. */
export async function browserTier({ base, mocked, live, voice, deadline, playwright, budget }) {
  if (!playwright)
    return skipAll(
      [...BROWSER_IDS, ...(mocked ? ['C5'] : [])],
      'the playwright library was not found (set PLAYWRIGHT_MODULE)',
    )
  const mocks = mocked ? await import('../../tests/visual/mocks.mjs') : null
  const args =
    mocked || voice
      ? [
          '--use-fake-ui-for-media-stream',
          '--use-fake-device-for-media-stream',
          '--autoplay-policy=no-user-gesture-required',
        ]
      : []
  const browser = await playwright.chromium.launch({ args })
  const ctx = { browser, mocks, base, budget, live }
  try {
    const out = []
    out.push(
      ...(await step(
        ['A2', 'A4', 'A5', 'C1', 'C4', 'C6', 'C7', 'D2'],
        deadline,
        () => coreLoop(ctx),
        budget,
      )),
    )
    out.push(...(await step(['C2'], deadline, () => micMissing(ctx), budget)))
    if (mocked || voice) out.push(...(await step(['C3'], deadline, () => voicePath(ctx), budget)))
    else
      out.push(
        ...skipAll(
          ['C3'],
          'a live run needs --voice (fake media flags and one Transcribe presign)',
        ),
      )
    // The Group H steps each open their own page, so they run together.
    const second = await Promise.all([
      step(['H6', 'H14'], deadline, () => gracefulFailure(ctx)),
      step(['H8'], deadline, () => hostileInput(ctx)),
      step(['H9'], deadline, () => thumbReach(ctx)),
      step(['H7'], deadline, () => emptyStates(ctx)),
      step(['H15'], deadline, () => spanishLang(ctx)),
    ])
    out.push(...second.flat())
    out.push(...(await step(['E1', 'E4', 'E5'], deadline, () => accessibility(ctx))))
    out.push(...(await step(['E2'], deadline, () => performance(ctx))))
    if (mocked) out.push(...(await step(['C5'], deadline, () => targetsInPage(ctx))))
    return out
  } finally {
    await browser.close()
  }
}
