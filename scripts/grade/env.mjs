// The page environment the browser checks share: one context and page, mocked or plain.

import { STARTED_KEY } from '../../src/lib/visitor.ts'

/** The error code of every 429 an /api call answered in a page, in order; checks-page reads it to retry or skip. */
export const limited = []

/** One page in a fresh context: mocked (makeEnv) or plain. `firstVisit` opens the landing page, as a judge would see it. Counts getUserMedia calls and logs requests. */
export async function openEnv({
  browser,
  mocks,
  base,
  scheme = 'light',
  w = 390,
  h = 844,
  mic = 'none',
  firstVisit = false,
}) {
  let e
  if (mocks) {
    e = await mocks.makeEnv({ browser, scheme, w, h, firstVisit })
  } else {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      colorScheme: scheme,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
      permissions: mic === 'fake' ? ['microphone'] : [],
    })
    const page = await ctx.newPage()
    if (!firstVisit) await page.addInitScript((k) => localStorage.setItem(k, '1'), STARTED_KEY)
    const log = []
    page.on('console', (m) => m.type() === 'error' && log.push(`console.error: ${m.text()}`))
    page.on('pageerror', (err) => log.push(`pageerror: ${err.message}`))
    e = {
      ctx,
      page,
      log,
      state: {},
      async go(path = '/') {
        await page.goto(base + path)
        await page.waitForSelector('.shell .top, .shell [role=alert]', { timeout: 15000 })
        await mocksSettle(page)
      },
      close: () => ctx.close(),
    }
  }
  e.page.setDefaultTimeout(15000)
  e.page.on('response', async (r) => {
    if (r.status() !== 429 || !r.url().includes('/api/')) return
    const body = await r.json().catch(() => ({}))
    limited.push(body?.error?.code ?? 'rate_limited')
  })
  e.requests = []
  e.page.on('request', (r) => {
    if (/^(https?|wss?):/.test(r.url())) e.requests.push(r.url())
  })
  e.page.on('websocket', (ws) => e.requests.push(ws.url()))
  await e.page.addInitScript((rejectMic) => {
    window.gumCalls = 0
    window.firstPlayingAt = 0
    // The app's audio elements are never attached to the page, so their events cannot be caught on
    // the document; listen from play(). The silent clip that unlocks audio on the first tap is not the example.
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener('playing', () => {
        if (!window.firstPlayingAt && !this.currentSrc.startsWith('data:audio/wav'))
          window.firstPlayingAt = performance.now()
      })
      return play.apply(this, args)
    }
    const md = navigator.mediaDevices
    if (md?.getUserMedia) {
      const real = md.getUserMedia.bind(md)
      md.getUserMedia = (...a) => {
        window.gumCalls++
        return rejectMic
          ? Promise.reject(new DOMException('no device', 'NotFoundError'))
          : real(...a)
      }
    }
  }, mic === 'reject')
  return e
}

async function mocksSettle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
}

export const timed = async (fn) => {
  const t0 = Date.now()
  await fn()
  return Date.now() - t0
}
