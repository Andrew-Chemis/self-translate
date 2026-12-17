// Mock layer for the screenshot suite: every network call the app makes is answered here, so the
// built app runs offline. The backend, the Transcribe socket and the microphone are all fake.
import { createRequire } from 'node:module'
import { SAMPLE_PHRASES } from '../../shared/phrases.ts'

const require = createRequire(import.meta.url)
const { EventStreamCodec } = require('@smithy/eventstream-codec')
const { toUtf8, fromUtf8 } = require('@smithy/util-utf8')
const codec = new EventStreamCodec(toUtf8, fromUtf8)

import { chromium } from './playwright.mjs'
export { chromium }
export const BASE = process.env.VISUAL_BASE_URL ?? 'http://localhost:4173'
export const AUDIO_MS = 3000

/** A silent MP3 made in code: MPEG-1 Layer III, 128 kbps, 44.1 kHz frames of zeros (26 ms each). */
function silentMp3(ms) {
  const frame = Buffer.alloc(417)
  frame.set([0xff, 0xfb, 0x90, 0x00])
  return Buffer.concat(Array.from({ length: Math.ceil(ms / 26.1) }, () => frame))
}
export const MP3 = silentMp3(AUDIO_MS).toString('base64')

const hdr = (type, extra = {}) => ({
  ':message-type': { type: 'string', value: type },
  ...extra,
})
export const tframe = (partial, text) =>
  Buffer.from(
    codec.encode({
      headers: hdr('event', {
        ':event-type': { type: 'string', value: 'TranscriptEvent' },
        ':content-type': { type: 'string', value: 'application/json' },
      }),
      body: fromUtf8(
        JSON.stringify({
          Transcript: {
            Results: [
              {
                ResultId: 'r' + Math.random(),
                IsPartial: partial,
                Alternatives: [{ Transcript: text }],
              },
            ],
          },
        }),
      ),
    }),
  )
export const eframe = (msg) =>
  Buffer.from(
    codec.encode({
      headers: hdr('exception', {
        ':exception-type': { type: 'string', value: 'BadRequestException' },
        ':content-type': { type: 'string', value: 'application/json' },
      }),
      body: fromUtf8(JSON.stringify({ Message: msg })),
    }),
  )

// ---- lexicon: [word, reading, romaji, meaning, chunk]
const L = (natural, literal, rows) => ({
  natural,
  literal,
  gloss: rows.map(([word, reading, romaji, meaning, chunk]) => ({
    word,
    reading,
    romaji,
    meaning,
    chunk,
  })),
})
export const LEX = {
  'Nice to meet you.': {
    ja: L('はじめまして。', 'First time (meeting).', [
      ['はじめまして', 'はじめまして', 'hajimemashite', 'nice to meet you', 0],
      ['。', '', '', '', 0],
    ]),
    es: L('Mucho gusto.', 'Much pleasure.', [
      ['Mucho', '', '', 'much', 0],
      ['gusto', '', '', 'pleasure', 0],
    ]),
  },
  'Could we have a table for two, please?': {
    ja: L(
      '二人用のテーブルをお願いできますか。',
      'Table for two people (object) can you request?',
      [
        ['二人用', 'ふたりよう', 'futari-you', 'for two people', 0],
        ['の', 'の', 'no', "('s)", 0],
        ['テーブル', 'てーぶる', 'teeburu', 'table', 1],
        ['を', 'を', 'o', '(object)', 1],
        ['お願い', 'おねがい', 'onegai', 'request', 2],
        ['できます', 'できます', 'dekimasu', 'can do', 2],
        ['か', 'か', 'ka', '(question)', 2],
      ],
    ),
    es: L(
      '¿Podríamos tener una mesa para dos, por favor?',
      'Could-we have a table for two, please?',
      [
        ['¿Podríamos', '', '', 'could we', 0],
        ['tener', '', '', 'have', 0],
        ['una', '', '', 'a', 1],
        ['mesa', '', '', 'table', 1],
        ['para', '', '', 'for', 2],
        ['dos', '', '', 'two', 2],
        ['por', '', '', 'for', 3],
        ['favor', '', '', 'favor', 3],
      ],
    ),
  },
  'Where is the bathroom?': {
    ja: L('トイレはどこですか。', 'Bathroom (topic) where is?', [
      ['トイレ', 'といれ', 'toire', 'bathroom', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['どこ', 'どこ', 'doko', 'where', 1],
      ['です', 'です', 'desu', 'is', 1],
      ['か', 'か', 'ka', '(question)', 1],
    ]),
    es: L('¿Dónde está el baño?', 'Where is the bathroom?', [
      ['¿Dónde', '', '', 'where', 0],
      ['está', '', '', 'is', 0],
      ['el', '', '', 'the', 1],
      ['baño', '', '', 'bathroom', 1],
    ]),
  },
  'Thank you very much.': {
    ja: L('どうもありがとうございます。', 'Very thank-you is.', [
      ['どうも', 'どうも', 'doumo', 'very much', 0],
      ['ありがとう', 'ありがとう', 'arigatou', 'thank you', 1],
      ['ございます', 'ございます', 'gozaimasu', '(polite)', 1],
    ]),
    es: L('Muchas gracias.', 'Many thanks.', [
      ['Muchas', '', '', 'many', 0],
      ['gracias', '', '', 'thanks', 0],
    ]),
  },
  'Where is the nearest train station?': {
    ja: L('一番近い駅はどこですか。', 'Nearest station (topic) where is?', [
      ['一番', 'いちばん', 'ichiban', 'most', 0],
      ['近い', 'ちかい', 'chikai', 'near', 0],
      ['駅', 'えき', 'eki', 'station', 1],
      ['は', 'は', 'wa', '(topic)', 1],
      ['どこ', 'どこ', 'doko', 'where', 2],
      ['です', 'です', 'desu', 'is', 2],
      ['か', 'か', 'ka', '(question)', 2],
    ]),
    es: L(
      '¿Dónde está la estación de tren más cercana?',
      'Where is the station of train most near?',
      [
        ['¿Dónde', '', '', 'where', 0],
        ['está', '', '', 'is', 0],
        ['la', '', '', 'the', 1],
        ['estación', '', '', 'station', 1],
        ['de', '', '', 'of', 2],
        ['tren', '', '', 'train', 2],
        ['más', '', '', 'most', 3],
        ['cercana', '', '', 'near', 3],
      ],
    ),
  },
  'I would like the soup without onions.': {
    ja: L('玉ねぎ抜きのスープをお願いします。', 'Onion-less soup (object) please.', [
      ['玉ねぎ', 'たまねぎ', 'tamanegi', 'onion', 0],
      ['抜き', 'ぬき', 'nuki', 'without', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['スープ', 'すーぷ', 'suupu', 'soup', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['お願いします', 'おねがいします', 'onegaishimasu', 'please', 2],
    ]),
    es: L('Quisiera la sopa sin cebolla.', 'I-would-like the soup without onion.', [
      ['Quisiera', '', '', 'I would like', 0],
      ['la', '', '', 'the', 1],
      ['sopa', '', '', 'soup', 1],
      ['sin', '', '', 'without', 2],
      ['cebolla', '', '', 'onion', 2],
    ]),
  },

  'I am hungry.': {
    ja: L('お腹が空きました。', 'Stomach (subject) became empty.', [
      ['お腹', 'おなか', 'onaka', 'stomach', 0],
      ['が', 'が', 'ga', '(subject)', 0],
      ['空きました', 'すきました', 'sukimashita', 'became empty', 1],
    ]),
    es: L('Tengo hambre.', 'I-have hunger.', [
      ['Tengo', '', '', 'I have', 0],
      ['hambre', '', '', 'hunger', 0],
    ]),
  },
  'My name is Sam.': {
    ja: L('私の名前はサムです。', 'My name (topic) Sam is.', [
      ['私', 'わたし', 'watashi', 'I', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['名前', 'なまえ', 'namae', 'name', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['サム', 'さむ', 'samu', 'Sam', 1],
      ['です', 'です', 'desu', 'is', 1],
    ]),
    es: L('Me llamo Sam.', 'Myself I-call Sam.', [
      ['Me', '', '', 'myself', 0],
      ['llamo', '', '', 'I call', 0],
      ['Sam', '', '', 'Sam', 1],
    ]),
  },
  'Could you speak a little more slowly?': {
    ja: L(
      'もう少しゆっくり話していただけますか。',
      'A little more slowly speaking could-you-receive?',
      [
        ['もう', 'もう', 'mou', 'more', 0],
        ['少し', 'すこし', 'sukoshi', 'a little', 0],
        ['ゆっくり', 'ゆっくり', 'yukkuri', 'slowly', 1],
        ['話して', 'はなして', 'hanashite', 'speaking', 2],
        ['いただけます', 'いただけます', 'itadakemasu', 'could you', 2],
        ['か', 'か', 'ka', '(question)', 2],
      ],
    ),
    es: L('¿Podría hablar un poco más despacio?', 'Could-you speak a little more slowly?', [
      ['¿Podría', '', '', 'could you', 0],
      ['hablar', '', '', 'speak', 0],
      ['un', '', '', 'a', 1],
      ['poco', '', '', 'little', 1],
      ['más', '', '', 'more', 2],
      ['despacio', '', '', 'slowly', 2],
    ]),
  },
  'Would it be possible to change my reservation to Friday evening?': {
    ja: L(
      '予約を金曜日の夜に変更することは可能でしょうか。',
      'Reservation (object) Friday-evening to changing (topic) possible?',
      [
        ['予約', 'よやく', 'yoyaku', 'reservation', 0],
        ['を', 'を', 'o', '(object)', 0],
        ['金曜日', 'きんようび', 'kinyoubi', 'Friday', 1],
        ['の', 'の', 'no', "('s)", 1],
        ['夜', 'よる', 'yoru', 'evening', 1],
        ['に', 'に', 'ni', 'to', 1],
        ['変更する', 'へんこうする', 'henkou suru', 'to change', 2],
        ['こと', 'こと', 'koto', '(nominalizer)', 2],
        ['は', 'は', 'wa', '(topic)', 2],
        ['可能', 'かのう', 'kanou', 'possible', 3],
        ['でしょう', 'でしょう', 'deshou', 'would be', 3],
        ['か', 'か', 'ka', '(question)', 3],
      ],
    ),
    es: L(
      '¿Sería posible cambiar mi reserva para el viernes por la noche?',
      'Would-be possible to-change my reservation for the Friday by the night?',
      [
        ['¿Sería', '', '', 'would be', 0],
        ['posible', '', '', 'possible', 0],
        ['cambiar', '', '', 'to change', 1],
        ['mi', '', '', 'my', 1],
        ['reserva', '', '', 'reservation', 1],
        ['para', '', '', 'for', 2],
        ['el', '', '', 'the', 2],
        ['viernes', '', '', 'Friday', 2],
        ['por', '', '', 'by', 3],
        ['la', '', '', 'the', 3],
        ['noche', '', '', 'night', 3],
      ],
    ),
  },
  'Good morning.': {
    ja: L('おはようございます。', 'Early (polite).', [
      ['おはよう', 'おはよう', 'ohayou', 'good morning', 0],
      ['ございます', 'ございます', 'gozaimasu', '(polite)', 0],
    ]),
    es: L('Buenos días.', 'Good days.', [
      ['Buenos', '', '', 'good', 0],
      ['días', '', '', 'days', 0],
    ]),
  },
  "I'd like a table by the window.": {
    ja: L('窓際の席をお願いします。', 'Window-side seat please.', [
      ['窓際', 'まどぎわ', 'madogiwa', 'by the window', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['席', 'せき', 'seki', 'seat', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['お願いします', 'おねがいします', 'onegaishimasu', 'please', 2],
    ]),
    es: L('Quisiera una mesa junto a la ventana.', 'I-would-like a table next to the window.', [
      ['Quisiera', '', '', 'I would like', 0],
      ['una', '', '', 'a', 1],
      ['mesa', '', '', 'table', 1],
      ['junto', '', '', 'next', 2],
      ['a', '', '', 'to', 2],
      ['la', '', '', 'the', 3],
      ['ventana', '', '', 'window', 3],
    ]),
  },
}
// Anything not in the lexicon falls back to this, with english kept as typed.
const FALLBACK = LEX["I'd like a table by the window."]

function build(english, lang, { estimated = false } = {}) {
  const base = (LEX[english] ?? { ja: FALLBACK.ja, es: FALLBACK.es })[lang]
  const gloss = base.gloss
  const total = gloss.reduce((n, g) => n + Math.max(1, g.word.length), 0)
  let t = 150
  const span = AUDIO_MS - 400
  const words = gloss.map((g) => {
    const d = (Math.max(1, g.word.length) / total) * span
    const s = { startMs: Math.round(t), endMs: Math.round(t + d) }
    t += d
    return s
  })
  const chunks = []
  gloss.forEach((g, i) => {
    const c = chunks[g.chunk]
    if (!c) chunks[g.chunk] = { startMs: words[i].startMs, endMs: words[i].endMs }
    else c.endMs = words[i].endMs
  })
  return {
    natural: base.natural,
    literal: base.literal,
    gloss,
    timings: { words, chunks, estimated },
  }
}

export function phraseResult(english, lang, over = {}) {
  const b = build(english, lang)
  return {
    id: null,
    saved: false,
    target_lang: lang,
    english,
    voice_id: lang === 'ja' ? 'Kazuha' : 'Lupe',
    audio_mp3: MP3,
    created_at: new Date().toISOString(),
    ...b,
    ...over,
  }
}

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
      voice_id: lang === 'ja' ? 'Kazuha' : 'Lupe',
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

/** One browser context and page with every route mocked. `state` holds knobs the routes read per request. */
export async function makeEnv({
  browser,
  scheme = 'dark',
  signedIn = false,
  w = 390,
  h = 844,
  seed = 7,
  reducedMotion = 'no-preference',
} = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    permissions: ['microphone'],
    colorScheme: scheme,
    reducedMotion,
    serviceWorkers: 'block',
  })
  const page = await ctx.newPage()
  const log = []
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
    exampleError: null,
    checkError: null,
    checkResult: null,
    speechFail: false,
    phrasesAudioFailed: false,
    transcribeUrlError: null,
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
  await page.route('**/api/health', (r) => json(r, { ok: true, backend: 'up' }))
  await page.route('**/api/usage', (r) =>
    state.signedIn
      ? json(r, { used: 30 - state.usageRemaining, limit: 30, remaining: state.usageRemaining })
      : json(r, apiError('unauthorized', 'Sign in to see your daily usage.'), 401),
  )
  await page.route('**/api/costs', (r) =>
    json(r, {
      day: new Date().toISOString().slice(0, 10),
      today: { sentences: 41, recordings: 18, examples: 6 },
      limits: {
        sentencesPerUser: 30,
        sentencesAnonymous: 20,
        sentencesTotal: 200,
        recordingsTotal: 150,
        examplesTotal: 60,
      },
      estimate: {
        perSentenceUsd: 0.00233,
        lines: [
          { label: 'Transcribe streaming', usd: 0.0024 },
          { label: 'Polly neural', usd: 0.00128 },
          { label: 'Claude Haiku 5.5', usd: 0.00029 },
        ],
        modelId: 'us.anthropic.claude-haiku-5-5-v1:0',
        modelPriced: true,
        priceDate: '2026-12-17',
      },
    }),
  )
  await page.route('**/api/transcribe-url', async (r) => {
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
    const english = SAMPLE_PHRASES.find((p) => p.id === b.phraseId)?.english ?? 'Nice to meet you.'
    state.shown.push(english)
    json(r, phraseResult(english, b.targetLang))
  })
  await page.route('**/api/phrases', async (r) => {
    const b = r.request().postDataJSON()
    state.lastPhrasesBody = b
    if (state.phrasesDelay) await sleep(state.phrasesDelay)
    if (state.phrasesError) {
      const [s, m, c] = state.phrasesError
      return json(r, apiError(c, m), s)
    }
    const res = phraseResult(b.english, b.targetLang, {
      saved: state.signedIn,
      id: state.signedIn ? 'p5' : null,
    })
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
    await sleep(600)
    if (state.speechFail)
      return json(r, apiError('speech_failed', 'The audio could not be made. Try again.'), 502)
    json(r, phraseResult(b.english, b.targetLang))
  })
  await page.route('**/api/check', async (r) => {
    if (state.checkDelay) await sleep(state.checkDelay)
    if (state.checkError) {
      const [s, m, c] = state.checkError
      return json(r, apiError(c, m), s)
    }
    json(
      r,
      state.checkResult ?? {
        back_translation: 'I would like a seat by the window, please.',
        verdict: 'correct',
        note: 'Natural and polite. A native speaker might also say 窓側の席で.',
      },
    )
  })

  // ---- backend: auth + data (same origin, so no CORS)
  const dueRow = (row) =>
    row.practice_again || (row.next_review_at && Date.parse(row.next_review_at) <= Date.now())
  await page.route('**/bk/**', async (r) => {
    const req = r.request()
    const url = new URL(req.url())
    const p = url.pathname.replace(/^\/bk/, '')
    const method = req.method()
    if (p.startsWith('/auth/')) {
      const a = p.slice(6)
      if (a === 'get-session') return json(r, state.signedIn ? SESSION() : null)
      if (a === 'token')
        return state.signedIn
          ? json(r, { token: JWT() })
          : json(r, { message: 'Unauthorized' }, 401)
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
      if (a === 'change-password') return json(r, { token: null, user: USER })
      state.unhandled.push(`${method} ${p}`)
      return json(r, { message: 'not mocked' }, 404)
    }
    if (p.startsWith('/rest/phrases')) {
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
      if (method === 'GET') {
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
        if (state.ws.mode === 'ok') ws.send(tframe(false, state.ws.final))
        ws.close()
        return
      }
      n++
      if (state.ws.mode === 'exception' && n === 3) {
        ws.send(
          eframe(
            state.ws.error ||
              'Your request timed out because no new audio was received for 15 seconds.',
          ),
        )
        return
      }
      if (n === 3 && !sentPartial && state.ws.mode === 'ok') {
        sentPartial = true
        ws.send(tframe(true, state.ws.partial))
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
      await page.waitForTimeout(300)
    },
    /** Page-absolute box of the first match, or null. */
    async rect(sel, nth = 0) {
      return page.evaluate(
        ([q, n]) => {
          const e = document.querySelectorAll(q)[n]
          if (!e) return null
          const r = e.getBoundingClientRect()
          return {
            x: Math.round(r.x * 10) / 10,
            y: Math.round((r.y + scrollY) * 10) / 10,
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
