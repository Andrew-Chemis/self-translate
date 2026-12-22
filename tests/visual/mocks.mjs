// Mock layer for the screenshot suite: every network call the app makes is answered here, so the
// built app runs offline. The backend, the Transcribe socket and the microphone are all fake.
import { LANGUAGES } from '../../shared/languages.ts'
import { SAMPLE_PHRASES } from '../../shared/phrases.ts'
import { exceptionFrame, transcriptFrame } from '../fixtures/frames.ts'
import { MP3, build, phraseResult } from '../fixtures/phrases.ts'
import { partnerLine } from '../fixtures/proof.ts'
import { MEANT_ENGLISH, meaningFixture, meantResult } from '../fixtures/spoken.ts'
import { costsFixture, usageFixture } from '../fixtures/summaries.ts'
import { STARTED_KEY } from '../../src/lib/visitor.ts'
import { chromium } from './playwright.mjs'

export { chromium }
export const BASE = process.env.VISUAL_BASE_URL ?? 'http://localhost:4173'

const DAY = 86400000
const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString()
export function makeRows() {
  const r = (id, lang, english, daysAgo, o) => {
    const b = build(english, lang)
    return {
      id,
      target_lang: lang,
      english,
      natural_text: b.natural,
      literal_text: b.literal,
      gloss: b.gloss,
      timings: b.timings,
      voice_id: LANGUAGES[lang].pollyVoiceId,
      practice_again: false,
      created_at: iso(-daysAgo * DAY),
      last_practiced_at: null,
      practice_count: 0,
      interval_days: 0,
      next_review_at: null,
      ...o,
    }
  }
  return [
    r('p1', 'ja', 'Nice to meet you.', 20, {
      last_practiced_at: iso(-2 * DAY),
      practice_count: 6,
      interval_days: 14,
      next_review_at: iso(12 * DAY),
    }),
    r('p2', 'ja', 'Where is the bathroom?', 9, {
      practice_again: true,
      last_practiced_at: iso(-1 * DAY),
      practice_count: 2,
      interval_days: 1,
      next_review_at: iso(-3600_000),
    }),
    r('p3', 'ja', 'Thank you very much.', 15, {
      last_practiced_at: iso(-DAY * 3),
      practice_count: 9,
      interval_days: 30,
      next_review_at: iso(27 * DAY),
    }),
    r('p4', 'ja', 'Could we have a table for two, please?', 6, {
      last_practiced_at: iso(-DAY * 4),
      practice_count: 3,
      interval_days: 2,
      next_review_at: iso(-2 * 3600_000),
    }),
    r('p5', 'ja', "I'd like a table by the window.", 1, { practice_again: true, timings: null }),
    r('p6', 'es', 'Where is the nearest train station?', 5, {
      practice_again: true,
      last_practiced_at: iso(-DAY),
      practice_count: 1,
      interval_days: 1,
      next_review_at: iso(-60_000),
    }),
    r('p7', 'es', 'Good morning.', 12, {
      last_practiced_at: iso(-DAY * 6),
      practice_count: 5,
      interval_days: 8,
      next_review_at: iso(2 * DAY),
    }),
    r('p8', 'es', 'I would like the soup without onions.', 2, {}),
  ]
}

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const JWT = () =>
  `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: 'user-1', email: 'sam@example.com', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`
const USER = {
  id: 'user-1',
  email: 'sam@example.com',
  name: 'sam',
  emailVerified: true,
  createdAt: iso(-30 * DAY),
  updatedAt: iso(-1 * DAY),
  image: null,
}
const SESSION = () => ({
  session: {
    id: 's1',
    userId: 'user-1',
    token: 'tok',
    expiresAt: iso(7 * DAY),
    createdAt: iso(-DAY),
    updatedAt: iso(-DAY),
    ipAddress: '',
    userAgent: '',
  },
  user: USER,
})

export const apiError = (code, message) => ({ error: { code, message } })

/**
 * state: mutable knobs read by the routes at request time.
 */
export const launch = () =>
  chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })

/**
 * Waits until the page stops moving: fonts loaded, and the scroll position and document height
 * unchanged across a few animation frames. Use it instead of a fixed sleep.
 */
export function settle(page, frames = 3) {
  return page.evaluate(async (n) => {
    await document.fonts.ready
    let last = ''
    let stable = 0
    while (stable < n) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const now = `${scrollX},${scrollY},${document.documentElement.scrollHeight}`
      stable = now === last ? stable + 1 : 0
      last = now
    }
  }, frames)
}

/** One browser context and page with every route mocked. `state` holds knobs the routes read per request. */
export async function makeEnv({
  browser,
  scheme = 'dark',
  signedIn = false,
  mic = 'granted',
  w = 390,
  h = 844,
  seed = 7,
  reducedMotion = 'reduce',
  // A first visit, which opens the landing page. Off by default: the other specs test the app itself.
  firstVisit = false,
} = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    permissions: mic === 'granted' ? ['microphone'] : [],
    colorScheme: scheme,
    reducedMotion,
    serviceWorkers: 'block',
  })
  const page = await ctx.newPage()
  if (!firstVisit)
    await page.addInitScript((key) => {
      try {
        localStorage.setItem(key, '1')
      } catch {
        // about:blank has no storage
      }
    }, STARTED_KEY)
  const log = []
  // `mic` is 'granted', 'denied' (getUserMedia rejects, as after a refused prompt) or 'absent' (no media devices).
  if (mic !== 'granted')
    await page.addInitScript((how) => {
      if (how === 'absent')
        Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
      else
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    }, mic)
  const state = {
    signedIn,
    rows: makeRows(),
    log,
    ws: {
      partial: "I'd like a table by the window",
      final: "I'd like a table by the window.",
      mode: 'ok',
      error: '',
    },
    phrasesError: null,
    phrasesCalls: [],
    // What /api/phrases answers for something said in the target language; `meaning` overrides it.
    heardCalls: [],
    meaning: null,
    speechCalls: [],
    exampleCalls: [],
    previewCalls: [],
    previewsError: false,
    checkCalls: 0,
    proofCalls: [],
    proofError: null,
    exampleError: null,
    checkError: null,
    checkResult: null,
    speechFail: false,
    speechDelay: 0,
    phrasesAudioFailed: false,
    phrasesUnsaved: false,
    transcribeUrlError: null,
    transcribeUrlDelay: 0,
    phrasesDelay: 0,
    exampleDelay: 0,
    checkDelay: 0,
    offline: false,
    phrasesSaved: false,
    historyDelay: 0,
    usageRemaining: 22,
    configError: false,
    transcribeHandler: null,
    phrasesText: null,
    lastPhrasesBody: null,
    unhandled: [],
    shown: [],
  }
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') log.push(`console.${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`))
  await page.addInitScript((initial) => {
    let a = initial
    Math.random = () => {
      a |= 0
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    window.layoutShiftSum = 0
    window.layoutShifts = []
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        if (!e.hadRecentInput) {
          window.layoutShiftSum += e.value
          window.layoutShifts.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime) })
        }
    }).observe({ type: 'layout-shift', buffered: true })
  }, seed)

  const json = (route, body, status = 200, headers = {}) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers })
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  await page.route('**/api/config', (r) =>
    state.configError
      ? json(r, apiError('internal', 'down'), 500)
      : json(r, { url: BASE + '/bk', publishableKey: 'pk_test' }),
  )
  await page.route('**/api/health', (r) => json(r, { ok: true, backend: 'up', version: '0.1.0' }))
  await page.route('**/api/usage', (r) =>
    state.signedIn
      ? json(r, usageFixture({ used: 30 - state.usageRemaining, remaining: state.usageRemaining }))
      : json(r, apiError('unauthorized', 'Sign in to see your daily usage.'), 401),
  )
  await page.route('**/api/costs', (r) =>
    json(r, costsFixture({ day: new Date().toISOString().slice(0, 10) })),
  )
  await page.route('**/api/transcribe-url', async (r) => {
    if (state.transcribeUrlDelay) await sleep(state.transcribeUrlDelay)
    if (state.transcribeUrlError) {
      const [s, m, c] = state.transcribeUrlError
      return json(r, apiError(c, m), s)
    }
    return json(r, {
      url: 'wss://transcribestreaming.us-west-2.amazonaws.com:8443/stream-transcription-websocket?language-code=en-US',
      expiresInSeconds: 60,
    })
  })
  await page.route('**/api/examples', async (r) => {
    const b = r.request().postDataJSON()
    if (state.exampleDelay) await sleep(state.exampleDelay)
    if (state.exampleError) {
      const [s, m, c] = state.exampleError
      return json(r, apiError(c, m), s)
    }
    state.exampleCalls.push(b.targetLang)
    const english = SAMPLE_PHRASES.find((p) => p.id === b.phraseId)?.english
    if (!english) return json(r, apiError('bad_request', `no sample phrase ${b.phraseId}`), 400)
    state.shown.push(english)
    json(r, phraseResult(english, b.targetLang))
  })
  // Target text of the examples the server holds; the mock holds them all, as a warmed server does.
  await page.route('**/api/example-previews', async (r) => {
    const b = r.request().postDataJSON()
    state.previewCalls.push(b.targetLang)
    if (state.previewsError) return json(r, apiError('internal', 'down'), 500)
    const previews = {}
    const readings = {}
    for (const id of b.ids) {
      const english = SAMPLE_PHRASES.find((p) => p.id === id)?.english
      if (!english) continue
      const result = phraseResult(english, b.targetLang)
      previews[id] = result.natural
      if (b.targetLang === 'ja') {
        const kana = result.gloss.map((g) => g.reading || g.word).join('')
        const romaji = result.gloss.map((g) => g.romaji || g.reading || g.word).join(' ')
        readings[id] = { kana, romaji }
      }
    }
    json(r, { previews, readings })
  })
  await page.route('**/api/phrases', async (r) => {
    const b = r.request().postDataJSON()
    if (b.heard !== undefined) {
      state.heardCalls.push(b)
      if (state.phrasesDelay) await sleep(state.phrasesDelay)
      if (state.phrasesError) {
        const [s, m, c] = state.phrasesError
        return json(r, apiError(c, m), s)
      }
      return json(r, state.meaning ?? meaningFixture(b.targetLang))
    }
    state.lastPhrasesBody = b
    state.phrasesCalls.push(b.targetLang)
    if (state.phrasesDelay) await sleep(state.phrasesDelay)
    if (state.phrasesError) {
      const [s, m, c] = state.phrasesError
      return json(r, apiError(c, m), s)
    }
    const kept = state.signedIn && !state.phrasesUnsaved
    const saved = { saved: kept, id: kept ? 'p5' : null }
    const res =
      b.english === MEANT_ENGLISH
        ? meantResult(b.targetLang, saved)
        : phraseResult(b.english, b.targetLang, saved)
    if (state.phrasesAudioFailed)
      Object.assign(res, {
        audio_mp3: '',
        timings: null,
        audio_failed: true,
        warning:
          'The translation is ready, but the audio could not be made. Tap Retry audio to try again.',
      })
    json(r, res)
  })
  await page.route('**/api/speech', async (r) => {
    const b = r.request().postDataJSON()
    if (state.speechDelay) await sleep(state.speechDelay)
    if (state.speechFail)
      return json(r, apiError('speech_failed', 'The audio could not be made. Try again.'), 502)
    state.speechCalls.push(b)
    const id = 'a1b2c3d4-0000-4000-8000-a1b2c3d4e5f6'
    const saved = state.signedIn ? { saved: true, id } : {}
    const spoken = phraseResult(b.english, b.targetLang, saved)
    // The server speaks the sentence it was sent, which a corrected one differs from the sample's.
    if (spoken.natural !== b.natural) {
      Object.assign(spoken, {
        natural: b.natural,
        literal: b.literal,
        gloss: b.gloss,
        timings: null,
      })
    }
    json(r, spoken)
  })
  await page.route('**/api/check', async (r) => {
    state.checkCalls++
    if (state.checkDelay) await sleep(state.checkDelay)
    if (state.checkError) {
      const [s, m, c] = state.checkError
      return json(r, apiError(c, m), s)
    }
    // What the learner "said" is the prompt itself unless a test sets another reading.
    json(
      r,
      state.checkResult ?? {
        back_translation: r.request().postDataJSON().english,
        verdict: 'correct',
        note: 'Natural and polite.',
      },
    )
  })

  await page.route('**/api/proof/turn', async (r) => {
    const b = r.request().postDataJSON()
    state.proofCalls.push(b)
    if (state.proofError) {
      const [s, m, c] = state.proofError
      return json(r, apiError(c, m), s)
    }
    const learner = b.turns.filter((t) => t.who === 'learner').length + (b.reply ? 1 : 0)
    const partner = partnerLine(b.scenario, learner, b.lang)
    json(r, {
      ...partner,
      audio_mp3: MP3,
      voice_id: LANGUAGES[b.lang]?.pollyVoiceId ?? 'Kazuha',
      timings: null,
      used: b.reply && b.parts[0] ? [b.parts[0].id] : [],
      missed: b.reply && b.parts[1] ? [b.parts[1].id] : [],
      final: learner >= 3,
    })
  })

  // ---- backend: auth + data (same origin, so no CORS)
  const dueRow = (row) =>
    row.practice_again || (row.next_review_at && Date.parse(row.next_review_at) <= Date.now())
  const authRoute = async (r, p, method) => {
    const a = p.slice(6)
    if (a === 'get-session') return json(r, state.signedIn ? SESSION() : null)
    if (a === 'token')
      return state.signedIn ? json(r, { token: JWT() }) : json(r, { message: 'Unauthorized' }, 401)
    if (a === 'sign-in/email') {
      if (state.authError) return json(r, state.authError, 400)
      state.signedIn = true
      return json(r, { redirect: false, token: 'tok', user: USER })
    }
    if (a === 'sign-up/email') {
      if (state.authError) return json(r, state.authError, 400)
      return json(r, { token: null, user: USER })
    }
    if (a === 'sign-out') {
      state.signedIn = false
      return json(r, { success: true })
    }
    if (a === 'request-password-reset' || a === 'forget-password')
      return json(r, { status: true, message: 'ok' })
    if (a === 'reset-password') return json(r, { status: true })
    if (a === 'list-accounts')
      return json(r, [{ id: 'acc-1', providerId: state.googleOnly ? 'google' : 'credential' }])
    if (a === 'sign-in/social') {
      if (state.authError) return json(r, state.authError, 404)
      // Stands in for Google: the learner comes straight back, signed in.
      state.signedIn = true
      return json(r, { url: r.request().postDataJSON().callbackURL, redirect: true })
    }
    if (a === 'change-password') return json(r, { token: null, user: USER })
    state.unhandled.push(`${method} ${p}`)
    return json(r, { message: 'not mocked' }, 404)
  }
  const phrasesGet = (r, req, rows, q, lang) => {
    const sel = q.get('select') ?? ''
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    if (sel === 'audio_mp3')
      return single
        ? json(r, { audio_mp3: MP3 })
        : json(
            r,
            rows.map(() => ({ audio_mp3: MP3 })),
          )
    if (sel === 'id, interval_days, practice_again') return json(r, rows[0] ?? null)
    if (sel === 'last_practiced_at')
      return json(
        r,
        state.rows
          .filter((x) => x.last_practiced_at && (!lang || x.target_lang === lang.slice(3)))
          .map((x) => ({ last_practiced_at: x.last_practiced_at })),
      )
    // list
    if (q.get('order')?.includes('next_review_at'))
      rows.sort(
        (a, b) =>
          (a.next_review_at ? Date.parse(a.next_review_at) : 0) -
          (b.next_review_at ? Date.parse(b.next_review_at) : 0),
      )
    else rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
    const off = Number(q.get('offset') ?? 0),
      lim = Number(q.get('limit') ?? 1000)
    return json(r, rows.slice(off, off + lim))
  }
  const phrasesRoute = async (r, req, url, method) => {
    if (state.historyDelay) await sleep(state.historyDelay)
    const q = url.searchParams
    let rows = state.rows.slice()
    const lang = q.get('target_lang')
    if (lang?.startsWith('eq.')) rows = rows.filter((x) => x.target_lang === lang.slice(3))
    if (q.get('practice_again') === 'eq.true') rows = rows.filter((x) => x.practice_again)
    if (q.get('or')) rows = rows.filter(dueRow)
    const id = q.get('id')
    if (id?.startsWith('eq.')) rows = rows.filter((x) => x.id === id.slice(3))
    if (
      method === 'HEAD' ||
      (method === 'GET' &&
        (req.headers()['prefer'] ?? '').includes('count=exact') &&
        q.get('select') === 'id')
    ) {
      return r.fulfill({
        status: 200,
        headers: { 'content-range': `*/${rows.length}` },
        body: '',
      })
    }
    if (method === 'GET') return phrasesGet(r, req, rows, q, lang)
    if (method === 'PATCH') {
      const patch = req.postDataJSON()
      for (const x of rows) Object.assign(x, patch)
      return r.fulfill({ status: 204, body: '' })
    }
    if (method === 'DELETE') {
      const ids = new Set(rows.map((x) => x.id))
      state.rows = state.rows.filter((x) => !ids.has(x.id))
      return r.fulfill({ status: 204, body: '' })
    }
  }
  await page.route('**/bk/**', async (r) => {
    const req = r.request()
    const url = new URL(req.url())
    const p = url.pathname.replace(/^\/bk/, '')
    const method = req.method()
    if (p.startsWith('/auth/')) return authRoute(r, p, method)
    if (p.startsWith('/rest/phrases')) return phrasesRoute(r, req, url, method)
    if (p.startsWith('/rest/rpc/')) return r.fulfill({ status: 204, body: '' })
    state.unhandled.push(`${method} ${p}${url.search}`)
    return json(r, [], 200)
  })

  // ---- transcribe websocket
  await page.routeWebSocket(/transcribestreaming/, (ws) => {
    let n = 0,
      sentPartial = false,
      ended = false
    ws.onMessage((m) => {
      const len = typeof m === 'string' ? m.length : m.length
      if (len < 200) {
        // end-of-stream event
        if (ended) return
        ended = true
        if (state.ws.mode === 'silent') {
          ws.close()
          return
        }
        if (state.ws.mode === 'ok') ws.send(Buffer.from(transcriptFrame(false, state.ws.final)))
        ws.close()
        return
      }
      n++
      if (state.ws.mode === 'exception' && n === 3) {
        ws.send(
          Buffer.from(
            exceptionFrame(
              state.ws.error ||
                'Your request timed out because no new audio was received for 15 seconds.',
            ),
          ),
        )
        return
      }
      if (n === 3 && !sentPartial && state.ws.mode === 'ok') {
        sentPartial = true
        ws.send(Buffer.from(transcriptFrame(true, state.ws.partial)))
      }
    })
  })

  const api = {
    ctx,
    page,
    state,
    log,
    sleep,
    async go(path = '/') {
      await page.goto(BASE + path)
      await page.waitForSelector('.shell .top, .shell [role=alert]', { timeout: 8000 })
      await settle(page)
    },
    /** Page-absolute box of the first match, or null; a fixed or sticky bar is measured in the viewport, so a scroll does not read as a move. */
    async rect(sel, nth = 0) {
      return page.evaluate(
        ([q, n]) => {
          const e = document.querySelectorAll(q)[n]
          if (!e) return null
          const r = e.getBoundingClientRect()
          const bar = e.closest('.dock, .actionbar, .tabbar, .top') ?? e
          const pinned = ['fixed', 'sticky'].includes(getComputedStyle(bar).position)
          return {
            x: Math.round(r.x * 10) / 10,
            y: Math.round((r.y + (pinned ? 0 : scrollY)) * 10) / 10,
            w: Math.round(r.width * 10) / 10,
            h: Math.round(r.height * 10) / 10,
          }
        },
        [sel, nth],
      )
    },
    async close() {
      await ctx.close()
    },
  }
  return api
}
