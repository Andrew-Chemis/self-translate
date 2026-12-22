import { afterEach, describe, expect, it, vi } from 'vitest'
import { gloss } from './fixtures/phrases.ts'
import { costsFixture, usageFixture } from './fixtures/summaries.ts'
import { createApp, type AppDeps } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { ApiError } from '../server/errors.ts'
import { InMemoryExampleStore, type UserSession } from '../server/services/db.ts'
import { isFreshSignIn, sessionIdOf, type OwnerProof } from '../server/services/account.ts'
import { InMemoryUsageStore } from '../server/services/usage.ts'

const [A, B, C] = ['b-nice-to-meet-you', 'b-this-is-an-apple', 'b-cats-and-dogs'] as const

const translation = {
  natural: 'こんにちは',
  literal: 'Hello',
  gloss: [
    gloss('こんにちは', 0, { reading: 'こんにちは', romaji: 'konnichiwa', meaning: 'hello' }),
  ],
}

const speech = {
  audioBase64: 'QUJD',
  voiceId: 'Kazuha',
  marks: [{ time: 0, start: 0, end: 15, value: 'こんにちは' }],
  durationMs: 900,
}

function setup(overrides: Partial<AppDeps> = {}) {
  const insertPhrase = vi.fn(async () => ({ id: 'p1', created_at: '2026-12-16T00:00:00Z' }))
  const countPhrases = vi.fn(async () => 0)
  const session: UserSession = { userId: 'user-1', insertPhrase, countPhrases }
  const open = vi.fn(async (jwt: string) => {
    if (jwt !== 'good-jwt') throw new ApiError('unauthorized', 401, 'Your session has expired.')
    return session
  })
  const deps: AppDeps = {
    config: {
      ...loadConfig({
        AMPLIFY_BACKEND_URL: 'https://backend.example',
        AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'pk',
      }),
      caps: { perUser: 2, total: 10, anonymous: 1 },
      presignCaps: { perUser: 3, total: 20, anonymous: 2 },
      checkCaps: { perUser: 2, total: 10, anonymous: 1 },
      proofCaps: { perUser: 4, total: 10, anonymous: 4 },
      exampleCaps: { perUser: 4, total: 4, anonymous: 4 },
      ipRequestsPerMinute: 0,
    },
    translate: vi.fn(async () => translation),
    speak: vi.fn(async () => speech),
    meaning: vi.fn(async () => ({ understood: false as const })),
    check: vi.fn(async () => ({
      back_translation: 'Hello',
      verdict: 'correct' as const,
      note: 'Well said.',
    })),
    proofTurn: vi.fn(async () => ({
      line: 'こんにちは',
      reading: 'こんにちは',
      romaji: 'konnichiwa',
      english: 'Hello.',
      used: [],
      missed: [],
    })),
    presignTranscribe: vi.fn(
      async () => 'wss://transcribestreaming.us-west-2.amazonaws.com:8443/x',
    ),
    usage: new InMemoryUsageStore(() => '2026-12-16'),
    examples: new InMemoryExampleStore(),
    accounts: { delete: async () => false },
    users: { open },
    pingBackend: vi.fn(async () => 'ok' as const),
    ...overrides,
  }
  return { app: createApp(deps), deps, insertPhrase, countPhrases, open }
}

function post(app: ReturnType<typeof setup>['app'], path: string, body: unknown, jwt?: string) {
  return app.request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

afterEach(() => vi.restoreAllMocks())

describe('GET /api/health and /api/config', () => {
  it('answers health', async () => {
    const { app } = setup()
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, backend: 'ok' })
  })

  it('reports the configured services and caps, and nothing secret', async () => {
    const { app } = setup()
    const body = await (await app.request('/api/health')).json()
    expect(body.services.bedrock.modelId).toEqual(expect.any(String))
    expect(body.services.bedrock.region).toEqual(expect.any(String))
    expect(body.services.polly.voices).toEqual(['Kazuha', 'Lupe', 'Bianca'])
    expect(body.services.transcribe.languages).toEqual(['en-US', 'ja-JP', 'es-US', 'it-IT'])
    expect(body.caps.sentences).toEqual({ perUser: 2, anonymous: 1, total: 10 })
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(JSON.stringify(body)).not.toMatch(/backend\.example|publishable|key/i)
  })

  it('fails with 503 when the backend ping fails', async () => {
    const { app } = setup({ pingBackend: vi.fn(async () => 'down' as const) })
    const res = await app.request('/api/health')
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ ok: false, backend: 'down' })
  })

  it('stays healthy when no backend is configured (local development)', async () => {
    const { app } = setup({ pingBackend: vi.fn(async () => 'unconfigured' as const) })
    expect((await app.request('/api/health')).status).toBe(200)
  })

  it('exposes the backend URL and publishable key only', async () => {
    const { app } = setup()
    expect(await (await app.request('/api/config')).json()).toEqual({
      url: 'https://backend.example',
      publishableKey: 'pk',
    })
  })
})

describe('POST /api/phrases', () => {
  it('translates, speaks, saves as the signed-in user and returns the row', async () => {
    const { app, insertPhrase, open } = setup()
    const res = await post(
      app,
      '/api/phrases',
      { english: ' Hello ', targetLang: 'ja' },
      'good-jwt',
    )
    expect(res.status).toBe(200)
    expect(open).toHaveBeenCalledWith('good-jwt')
    const body = await res.json()
    expect(body).toMatchObject({
      id: 'p1',
      saved: true,
      english: 'Hello',
      natural: 'こんにちは',
      voice_id: 'Kazuha',
      audio_mp3: 'QUJD',
      target_lang: 'ja',
    })
    expect(insertPhrase).toHaveBeenCalledWith(
      expect.objectContaining({ english: 'Hello', target_lang: 'ja', audio_mp3: 'QUJD' }),
    )
  })

  it('runs the anonymous pipeline without saving', async () => {
    const { app, insertPhrase } = setup()
    const res = await post(app, '/api/phrases', { english: 'Hello', targetLang: 'es' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: null, saved: false })
    expect(insertPhrase).not.toHaveBeenCalled()
  })

  it('returns the result with a warning when the save fails', async () => {
    const { app } = setup({
      users: {
        open: async () => ({
          userId: 'u',
          insertPhrase: async () => null,
          countPhrases: async () => 0,
        }),
      },
    })
    const res = await post(app, '/api/phrases', { english: 'Hello', targetLang: 'ja' }, 'x')
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ saved: false, id: null })
    expect(body.warning).toContain('could not be saved')
  })

  it('rejects a bad JWT with 401 before spending any quota or model calls', async () => {
    const { app, deps } = setup()
    const res = await post(app, '/api/phrases', { english: 'Hello', targetLang: 'ja' }, 'bad-jwt')
    expect(res.status).toBe(401)
    expect(deps.translate).not.toHaveBeenCalled()
  })

  it.each([
    [{ english: '', targetLang: 'ja' }],
    [{ english: 'x'.repeat(301), targetLang: 'ja' }],
    [{ english: 'Hello', targetLang: 'fr' }],
    [{ targetLang: 'ja' }],
  ])('validates input %#', async (payload) => {
    const { app, deps } = setup()
    const res = await post(app, '/api/phrases', payload)
    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe('bad_request')
    expect(deps.translate).not.toHaveBeenCalled()
  })

  it('returns 429 with a friendly message at the per-user cap', async () => {
    const { app } = setup()
    for (let i = 0; i < 2; i++) {
      expect(
        (await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')).status,
      ).toBe(200)
    }
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')
    expect(res.status).toBe(429)
    const body = await res.json()
    expect(body.error.code).toBe('cap_user')
    expect(body.error.message).toContain('daily limit')
  })

  it('returns 429 at the anonymous cap', async () => {
    const { app } = setup()
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe('cap_anonymous')
  })

  it('surfaces a model refusal as 422 and skips speech', async () => {
    const { app, deps } = setup({
      translate: vi.fn(async () => {
        throw new ApiError('refused', 422, 'The model declined to translate that sentence.')
      }),
    })
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('refused')
    expect(deps.speak).not.toHaveBeenCalled()
  })

  it('returns the translation without audio when Polly fails, and does not save it', async () => {
    const { app, insertPhrase } = setup({
      speak: vi.fn(async () => {
        throw new ApiError('speech_failed', 502, 'Could not generate the audio.')
      }),
    })
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      natural: 'こんにちは',
      audio_mp3: '',
      audio_failed: true,
      saved: false,
      timings: null,
    })
    expect(insertPhrase).not.toHaveBeenCalled()
  })

  it('returns word timings from the speech marks with the phrase and saves them', async () => {
    const { app, insertPhrase } = setup()
    const body = await (
      await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')
    ).json()
    expect(body.timings).toEqual({
      words: [{ startMs: 0, endMs: 900 }],
      chunks: [{ startMs: 0, endMs: 900 }],
      estimated: false,
    })
    expect(insertPhrase).toHaveBeenCalledWith(expect.objectContaining({ timings: body.timings }))
  })

  it('estimates timings and says so when the speech marks are missing', async () => {
    const { app } = setup({ speak: vi.fn(async () => ({ ...speech, marks: null })) })
    const body = await (await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).json()
    expect(body.timings.estimated).toBe(true)
  })

  it('hides unexpected errors behind a generic 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = setup({
      translate: vi.fn(async () => {
        throw new Error('secret internals')
      }),
    })
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('secret internals')
  })
})

describe('POST /api/transcribe-url', () => {
  it('still records an answer to check once the sentences are used up, but not English', async () => {
    const { app } = setup()
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', { sentence: true })).status).toBe(429)
    const target = { language: 'ja-JP', sentence: true }
    expect((await post(app, '/api/transcribe-url', target)).status).toBe(429)
    expect((await post(app, '/api/transcribe-url', { language: 'ja-JP' })).status).toBe(200)
  })

  it('returns a short-lived presigned URL without consuming sentence quota', async () => {
    const { app } = setup()
    for (let i = 0; i < 2; i++) {
      const res = await post(app, '/api/transcribe-url', {})
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const body = await res.json()
      expect(body.url).toMatch(/^wss:\/\/transcribestreaming\./)
      expect(body.expiresInSeconds).toBeLessThanOrEqual(60)
    }
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
  })

  it('counts presigns against their own anonymous cap', async () => {
    const { app } = setup()
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(200)
    const res = await post(app, '/api/transcribe-url', {})
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe('cap_anonymous')
  })

  it('counts presigns per signed-in user and total', async () => {
    const { app } = setup()
    for (let i = 0; i < 3; i++) {
      expect((await post(app, '/api/transcribe-url', {}, 'good-jwt')).status).toBe(200)
    }
    const res = await post(app, '/api/transcribe-url', {}, 'good-jwt')
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe('cap_user')
  })

  it('signs for the requested language, defaulting to English', async () => {
    const { app, deps } = setup()
    await post(app, '/api/transcribe-url', {}, 'good-jwt')
    await post(app, '/api/transcribe-url', { language: 'ja-JP' }, 'good-jwt')
    await post(app, '/api/transcribe-url', { language: 'es-US' }, 'good-jwt')
    expect(vi.mocked(deps.presignTranscribe).mock.calls.map((c) => c[0])).toEqual([
      'en-US',
      'ja-JP',
      'es-US',
    ])
  })

  it('refuses other languages without spending a presign slot', async () => {
    const { app, deps } = setup()
    for (const language of ['fr-FR', 'ja', 7, null]) {
      expect((await post(app, '/api/transcribe-url', { language })).status).toBe(400)
    }
    expect(deps.presignTranscribe).not.toHaveBeenCalled()
    expect((await post(app, '/api/transcribe-url', { language: 'ja-JP' })).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(200)
  })

  it('counts a target-language presign against the same cap', async () => {
    const { app } = setup()
    expect((await post(app, '/api/transcribe-url', { language: 'ja-JP' })).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', { language: 'es-US' })).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(429)
  })

  it('refuses once the caller is already over their sentence cap', async () => {
    const { app } = setup()
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    const res = await post(app, '/api/transcribe-url', { sentence: true })
    expect(res.status).toBe(429)
  })

  it('gives the presign slot back when signing fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const presignTranscribe = vi
      .fn()
      .mockRejectedValueOnce(new Error('no credentials'))
      .mockResolvedValue('wss://transcribestreaming.us-west-2.amazonaws.com:8443/x')
    const { app } = setup({ presignTranscribe })
    const first = await post(app, '/api/transcribe-url', {})
    expect(first.status).toBe(502)
    expect((await first.json()).error.code).toBe('transcribe_unavailable')
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(200)
    expect((await post(app, '/api/transcribe-url', {})).status).toBe(200)
  })

  it('rejects an invalid JWT', async () => {
    const { app } = setup()
    expect((await post(app, '/api/transcribe-url', {}, 'nope')).status).toBe(401)
  })
})

describe('refunds after a failed phrase', () => {
  it('gives the slot back when translation fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const translate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('translate_failed', 502, 'down'))
      .mockResolvedValue(translation)
    const { app } = setup({ translate })
    const payload = { english: 'Hi', targetLang: 'ja' }
    expect((await post(app, '/api/phrases', payload)).status).toBe(502)
    // The anonymous cap is 1: this passes only because the failed call was refunded.
    expect((await post(app, '/api/phrases', payload)).status).toBe(200)
  })

  it('keeps the slot when only the speech fails, since the translation was paid for', async () => {
    const speak = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('speech_failed', 502, 'down'))
      .mockResolvedValue(speech)
    const { app } = setup({ speak })
    const payload = { english: 'Hi', targetLang: 'ja' }
    expect((await post(app, '/api/phrases', payload, 'good-jwt')).status).toBe(200)
    expect((await post(app, '/api/phrases', payload, 'good-jwt')).status).toBe(200)
    expect((await post(app, '/api/phrases', payload, 'good-jwt')).status).toBe(429)
  })

  it('keeps the slot for a refusal', async () => {
    const translate = vi.fn(async () => {
      throw new ApiError('refused', 422, 'declined')
    })
    const { app } = setup({ translate })
    const payload = { english: 'Hi', targetLang: 'ja' }
    expect((await post(app, '/api/phrases', payload)).status).toBe(422)
    expect((await post(app, '/api/phrases', payload)).status).toBe(429)
  })
})

describe('POST /api/examples', () => {
  it('serves a listed example and does not spend the anonymous sentence cap', async () => {
    const { app } = setup()
    for (const phraseId of [A, B, C]) {
      const res = await post(app, '/api/examples', { phraseId, targetLang: 'ja' })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ id: null, saved: false, target_lang: 'ja' })
    }
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
  })

  it('uses the fixed English text, not anything the client sends', async () => {
    const { app, deps } = setup()
    const res = await post(app, '/api/examples', { phraseId: A, targetLang: 'es', english: 'evil' })
    expect(res.status).toBe(200)
    expect(deps.translate).toHaveBeenCalledWith(expect.not.stringContaining('evil'), 'es')
  })

  it('caches per instance: a repeat makes no model call', async () => {
    const { app, deps } = setup()
    await post(app, '/api/examples', { phraseId: B, targetLang: 'ja' })
    await post(app, '/api/examples', { phraseId: B, targetLang: 'ja' })
    await post(app, '/api/examples', { phraseId: B, targetLang: 'ja' })
    expect(deps.translate).toHaveBeenCalledOnce()
    expect(deps.speak).toHaveBeenCalledOnce()
  })

  it('serves cached examples after the example budget is spent', async () => {
    const { app } = setup()
    for (const phraseId of [A, B, C])
      await post(app, '/api/examples', { phraseId, targetLang: 'ja' })
    await post(app, '/api/examples', { phraseId: A, targetLang: 'es' })
    expect((await post(app, '/api/examples', { phraseId: B, targetLang: 'es' })).status).toBe(429)
    expect((await post(app, '/api/examples', { phraseId: A, targetLang: 'ja' })).status).toBe(200)
  })

  it.each([
    [{ phraseId: 'b-not-a-phrase', targetLang: 'ja' }],
    [{ phraseId: 0, targetLang: 'ja' }],
    [{ index: 0, targetLang: 'ja' }],
    [{ phraseId: A, targetLang: 'fr' }],
    [{}],
  ])('rejects %j', async (payload) => {
    const { app, deps } = setup()
    expect((await post(app, '/api/examples', payload)).status).toBe(400)
    expect(deps.translate).not.toHaveBeenCalled()
  })

  it('does not cache a failure and refunds its slot', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const translate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('translate_failed', 502, 'down'))
      .mockResolvedValue(translation)
    const { app } = setup({ translate })
    expect((await post(app, '/api/examples', { phraseId: A, targetLang: 'ja' })).status).toBe(502)
    expect((await post(app, '/api/examples', { phraseId: A, targetLang: 'ja' })).status).toBe(200)
  })
})

describe('POST /api/example-previews', () => {
  it('returns the stored target text and generates nothing', async () => {
    const { app, deps } = setup()
    await post(app, '/api/examples', { phraseId: A, targetLang: 'ja' })
    vi.mocked(deps.translate).mockClear()
    const res = await post(app, '/api/example-previews', {
      ids: [A, B, 'b-not-a-phrase', 7],
      targetLang: 'ja',
    })
    expect(res.status).toBe(200)
    expect((await res.json()).previews).toEqual({ [A]: 'こんにちは' })
    expect(deps.translate).not.toHaveBeenCalled()
    expect(await deps.usage.usedToday(null, 'example')).toBe(1)
  })

  it('reads the store once per example inside the cache window', async () => {
    const examples = new InMemoryExampleStore()
    const get = vi.spyOn(examples, 'get')
    const { app } = setup({ examples })
    for (let i = 0; i < 3; i++)
      await post(app, '/api/example-previews', { ids: [A], targetLang: 'es' })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('does not remember a store error, and asks again for a miss after 30 seconds', async () => {
    let clock = 1_000_000
    const examples = new InMemoryExampleStore()
    const get = vi.spyOn(examples, 'get').mockRejectedValueOnce(new Error('db down'))
    const { app } = setup({ examples, now: () => clock })
    const ask = async () =>
      (await (await post(app, '/api/example-previews', { ids: [A], targetLang: 'es' })).json())
        .previews
    expect(await ask()).toEqual({})
    expect(await ask()).toEqual({})
    expect(get).toHaveBeenCalledTimes(2)
    await ask()
    expect(get).toHaveBeenCalledTimes(2)
    clock += 31_000
    await ask()
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('gives kana and romaji for a Japanese example', async () => {
    const { app } = setup()
    await post(app, '/api/examples', { phraseId: A, targetLang: 'ja' })
    const body = await (
      await post(app, '/api/example-previews', { ids: [A], targetLang: 'ja' })
    ).json()
    expect(body.readings[A]).toEqual({ kana: expect.any(String), romaji: expect.any(String) })
  })

  it('counts the previews against the per-IP rate limit', async () => {
    const { app } = setup({
      config: { ...setup().deps.config, ipRequestsPerMinute: 1 },
      now: () => 1_000_000,
    })
    expect((await post(app, '/api/example-previews', { ids: [A], targetLang: 'ja' })).status).toBe(
      200,
    )
    expect((await post(app, '/api/example-previews', { ids: [A], targetLang: 'ja' })).status).toBe(
      429,
    )
  })

  it('rejects an unsupported language', async () => {
    const { app } = setup()
    expect((await post(app, '/api/example-previews', { ids: [A], targetLang: 'fr' })).status).toBe(
      400,
    )
  })
})

describe('examples storage and budget', () => {
  it('reads a stored example without a model call or a budget slot', async () => {
    const first = setup()
    await post(first.app, '/api/examples', { phraseId: A, targetLang: 'ja' })
    const store = first.deps.examples
    // A new instance has an empty in-memory cache but the same store.
    const second = setup({ examples: store, translate: vi.fn(async () => translation) })
    const res = await post(second.app, '/api/examples', { phraseId: A, targetLang: 'ja' })
    expect(res.status).toBe(200)
    expect(second.deps.translate).not.toHaveBeenCalled()
    expect(await second.deps.usage.usedToday(null, 'example')).toBe(0)
  })

  it('stores a generated example, but not one whose audio failed', async () => {
    const put = vi.fn(async () => {})
    const examples = { get: async () => null, put }
    const failing = setup({
      examples,
      speak: vi.fn(async () => {
        throw new ApiError('speech_failed', 502, 'x')
      }),
    })
    const res = await post(failing.app, '/api/examples', { phraseId: A, targetLang: 'ja' })
    expect((await res.json()).audio_failed).toBe(true)
    expect(put).not.toHaveBeenCalled()
    expect(await failing.deps.usage.usedToday(null, 'example')).toBe(0)

    const working = setup({ examples })
    await post(working.app, '/api/examples', { phraseId: B, targetLang: 'ja' })
    expect(put).toHaveBeenCalledWith('ja', B, expect.objectContaining({ natural: 'こんにちは' }))
  })

  it('answers cap_example with its own message when the example budget is spent', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { app } = setup({ examples: new InMemoryExampleStore() })
    // Budget is 4; the fifth distinct example is refused.
    for (const [lang, phraseId] of [
      ['ja', A],
      ['ja', B],
      ['ja', C],
      ['es', A],
    ] as const) {
      await post(app, '/api/examples', { phraseId, targetLang: lang })
    }
    const res = await post(app, '/api/examples', { phraseId: B, targetLang: 'es' })
    expect(res.status).toBe(429)
    const body = await res.json()
    expect(body.error.code).toBe('cap_example')
    expect(body.error.message).toContain('examples')
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ event: 'cap_hit', kind: 'example', scope: 'example' }),
    )
  })
})

describe('POST /api/speech', () => {
  const phrase = {
    english: 'Hello',
    natural: 'こんにちは',
    literal: 'Hello',
    gloss: translation.gloss,
    targetLang: 'ja',
  }

  it('retries the audio, saves for a signed-in user and counts one slot', async () => {
    const { app, insertPhrase, deps } = setup()
    const res = await post(app, '/api/speech', phrase, 'good-jwt')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      saved: true,
      audio_mp3: 'QUJD',
    })
    expect(insertPhrase).toHaveBeenCalledOnce()
    expect(deps.translate).not.toHaveBeenCalled()
    expect(await deps.usage.usedToday('user-1')).toBe(1)
  })

  it('gives the slot back and answers 502 when the audio fails again', async () => {
    const { app, deps } = setup({
      speak: vi.fn(async () => {
        throw new ApiError('speech_failed', 502, 'x')
      }),
    })
    const res = await post(app, '/api/speech', phrase)
    expect(res.status).toBe(502)
    expect((await res.json()).error.code).toBe('speech_failed')
    expect(await deps.usage.usedToday(null)).toBe(0)
  })

  it.each([
    [{ ...phrase, natural: '' }],
    [{ ...phrase, gloss: 'x' }],
    [{ ...phrase, targetLang: 'fr' }],
  ])('rejects %j', async (payload) => {
    const { app, deps } = setup()
    expect((await post(app, '/api/speech', payload)).status).toBe(400)
    expect(deps.speak).not.toHaveBeenCalled()
  })
})

describe('GET /api/costs', () => {
  it('reports today, the limits and an estimate with no sign-in', async () => {
    const { app } = setup()
    await post(app, '/api/transcribe-url', {})
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    const res = await app.request('/api/costs')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.today).toEqual({ sentences: 1, recordings: 1, examples: 0, checks: 0, proofs: 0 })
    expect(body.limits).toMatchObject({ sentencesPerUser: 2, sentencesTotal: 10, examplesTotal: 4 })
    expect(body.estimate.perSentenceUsd).toBeGreaterThan(0)
    expect(body.todayUsd).toBeGreaterThan(0)
    const shape = costsFixture()
    expect(Object.keys(body.today).toSorted()).toEqual(Object.keys(shape.today).toSorted())
    expect(Object.keys(body.limits).toSorted()).toEqual(Object.keys(shape.limits).toSorted())
    expect(Object.keys(body.estimate).toSorted()).toEqual(Object.keys(shape.estimate).toSorted())
    expect(body.estimate.priceDate).toBe('2026-12-17')
  })

  it('names the configured model and prices it', async () => {
    const base = setup().deps
    const { app } = setup({
      config: { ...base.config, modelId: 'us.anthropic.claude-haiku-4-5-20251001-v1:0' },
    })
    const body = await (await app.request('/api/costs')).json()
    expect(body.estimate.modelId).toBe('us.anthropic.claude-haiku-4-5-20251001-v1:0')
    expect(body.estimate.modelPriced).toBe(true)
    expect(body.estimate.lines.map((l: { label: string }) => l.label)).toContain('Claude Haiku 4.5')
  })
})

describe('per-IP rate limit', () => {
  const limited = () =>
    setup({
      config: { ...setup().deps.config, ipRequestsPerMinute: 2 },
      now: () => 1_000_000,
    })
  const from = (app: ReturnType<typeof setup>['app'], ip: string) =>
    app.request('/api/phrases', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.1, ${ip}` },
      body: JSON.stringify({ english: '', targetLang: 'ja' }),
    })

  it('answers 429 past the limit, per client IP, on the paid endpoints only', async () => {
    const { app } = limited()
    expect((await from(app, '1.1.1.1')).status).toBe(400)
    expect((await from(app, '1.1.1.1')).status).toBe(400)
    const res = await from(app, '1.1.1.1')
    expect(res.status).toBe(429)
    expect((await res.json()).error).toMatchObject({ code: 'rate_limited' })
    expect((await from(app, '2.2.2.2')).status).toBe(400)
    expect((await app.request('/api/health')).status).toBe(200)
  })
})

describe('GET /api/usage', () => {
  const get = (app: ReturnType<typeof setup>['app'], jwt?: string) =>
    app.request('/api/usage', { headers: jwt ? { authorization: `Bearer ${jwt}` } : {} })

  it('reports sentences used and left for the signed-in user', async () => {
    const { app } = setup()
    expect(await (await get(app, 'good-jwt')).json()).toEqual(
      usageFixture({ used: 0, limit: 2, remaining: 2 }),
    )
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')
    expect(await (await get(app, 'good-jwt')).json()).toEqual(
      usageFixture({ used: 1, limit: 2, remaining: 1 }),
    )
  })

  it('requires a valid session', async () => {
    const { app } = setup()
    expect((await get(app)).status).toBe(401)
    expect((await get(app, 'bad')).status).toBe(401)
  })
})

describe('saved phrase cap', () => {
  it('defaults to 300 and reads MAX_SAVED_PHRASES', () => {
    expect(loadConfig({}).maxSavedPhrases).toBe(300)
    expect(loadConfig({ MAX_SAVED_PHRASES: '5' }).maxSavedPhrases).toBe(5)
    expect(loadConfig({ MAX_SAVED_PHRASES: 'x' }).maxSavedPhrases).toBe(300)
  })

  it('shows the result with a clear message and skips the insert when history is full', async () => {
    const { app, insertPhrase, countPhrases, deps } = setup()
    deps.config.maxSavedPhrases = 2
    countPhrases.mockResolvedValue(2)
    const res = await post(app, '/api/phrases', { english: 'Hello', targetLang: 'ja' }, 'good-jwt')
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ saved: false, id: null, natural: 'こんにちは' })
    expect(body.warning).toContain('History is full: delete some phrases to save new ones')
    expect(insertPhrase).not.toHaveBeenCalled()
  })

  it('saves when one slot is left', async () => {
    const { app, insertPhrase, countPhrases, deps } = setup()
    deps.config.maxSavedPhrases = 2
    countPhrases.mockResolvedValue(1)
    const res = await post(app, '/api/phrases', { english: 'Hello', targetLang: 'ja' }, 'good-jwt')
    expect(await res.json()).toMatchObject({ saved: true })
    expect(insertPhrase).toHaveBeenCalledOnce()
  })
})

describe('POST /api/check', () => {
  const ok = { english: 'Hello', transcript: 'こんにちは', lang: 'ja' }

  it('returns the check and counts one check, not a sentence', async () => {
    const { app, deps } = setup()
    const res = await post(app, '/api/check', ok)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      back_translation: 'Hello',
      verdict: 'correct',
      note: 'Well said.',
    })
    expect(deps.check).toHaveBeenCalledWith('Hello', 'こんにちは', 'ja')
    expect(await deps.usage.usedToday(null, 'check')).toBe(1)
    expect(await deps.usage.usedToday(null, 'sentence')).toBe(0)
  })

  it.each([
    [{ ...ok, english: '' }],
    [{ ...ok, english: 'x'.repeat(301) }],
    [{ ...ok, transcript: '   ' }],
    [{ ...ok, transcript: 'x'.repeat(601) }],
    [{ ...ok, lang: 'fr' }],
    [{ transcript: 'a', lang: 'ja' }],
  ])('rejects a bad body before spending a slot: %j', async (body) => {
    const { app, deps } = setup()
    const res = await post(app, '/api/check', body)
    expect(res.status).toBe(400)
    expect(deps.check).not.toHaveBeenCalled()
    expect(await deps.usage.usedToday(null, 'check')).toBe(0)
  })

  it('does not drain the visitor sentence pool, and the sentence pool does not drain it', async () => {
    const { app } = setup()
    expect((await post(app, '/api/check', ok)).status).toBe(200)
    // The anonymous sentence cap is 1 and is still whole after a check.
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(429)
    expect((await post(app, '/api/check', ok)).status).toBe(429)
  })

  it('answers 429 over the anonymous cap without calling the model', async () => {
    const { app, deps } = setup()
    expect((await post(app, '/api/check', ok)).status).toBe(200)
    const res = await post(app, '/api/check', ok)
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe('cap_anonymous')
    expect(deps.check).toHaveBeenCalledOnce()
  })

  it('counts against the signed-in user cap', async () => {
    const { app, deps } = setup()
    for (let i = 0; i < 2; i++) {
      expect((await post(app, '/api/check', ok, 'good-jwt')).status).toBe(200)
    }
    const res = await post(app, '/api/check', ok, 'good-jwt')
    expect((await res.json()).error.code).toBe('cap_user')
    expect(await deps.usage.usedToday('user-1', 'check')).toBe(2)
  })

  it('refunds the slot when the check fails', async () => {
    const { app, deps } = setup({
      check: vi.fn(async () => {
        throw new ApiError('check_failed', 502, 'down')
      }),
    })
    const res = await post(app, '/api/check', ok)
    expect(res.status).toBe(502)
    expect(await deps.usage.usedToday(null, 'check')).toBe(0)
  })

  it('caps anonymous sentences per IP per day across translation and speech', async () => {
    const { deps } = setup()
    deps.config.anonymousSentencePerIpDaily = 1
    const capped = createApp(deps)
    const sentence = { english: 'Hello', targetLang: 'ja' }
    expect((await post(capped, '/api/phrases', sentence)).status).toBe(200)
    const res = await post(capped, '/api/phrases', sentence)
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe('cap_ip')
    expect((await post(capped, '/api/phrases', sentence, 'good-jwt')).status).toBe(200)
  })

  it('gives the per-IP use back when the check fails', async () => {
    const { deps } = setup()
    deps.config.anonymousCheckPerIpDaily = 1
    vi.mocked(deps.check).mockRejectedValueOnce(new ApiError('check_failed', 502, 'down'))
    const app = createApp(deps)
    expect((await post(app, '/api/check', ok)).status).toBe(502)
    expect((await post(app, '/api/check', ok)).status).toBe(200)
  })

  it('caps anonymous checks per IP per day, but not signed-in ones', async () => {
    const { deps } = setup()
    deps.config.anonymousCheckPerIpDaily = 2
    deps.config.checkCaps = { perUser: 50, total: 50, anonymous: 50 }
    const capped = createApp(deps)
    const from = (ip: string, jwt?: string) =>
      capped.request('/api/check', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cloudfront-viewer-address': `${ip}:4000`,
          ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify(ok),
      })
    expect((await from('1.1.1.1')).status).toBe(200)
    expect((await from('1.1.1.1')).status).toBe(200)
    const res = await from('1.1.1.1')
    expect(res.status).toBe(429)
    expect((await res.json()).error).toMatchObject({ code: 'cap_ip' })
    expect((await from('2.2.2.2')).status).toBe(200)
    expect((await from('1.1.1.1', 'good-jwt')).status).toBe(200)
  })

  it('is limited per IP', async () => {
    const { deps } = setup()
    deps.config.ipRequestsPerMinute = 1
    const limited = createApp(deps)
    expect((await post(limited, '/api/check', ok)).status).toBe(200)
    expect((await post(limited, '/api/check', ok)).status).toBe(429)
  })
})

describe('POST /api/account/delete', () => {
  const remove = vi.fn(async (_id: string, proof: OwnerProof) =>
    'password' in proof ? proof.password === 'right' : proof.sessionId === 'session-new',
  )
  const tokenFor = (sid: string) =>
    `x.${Buffer.from(JSON.stringify({ sid })).toString('base64url')}.x`

  it('deletes the caller, and only with their own password', async () => {
    const { app } = setup({ accounts: { delete: remove } })
    const wrong = await post(app, '/api/account/delete', { password: 'wrong' }, 'good-jwt')
    expect(wrong.status).toBe(400)
    expect(await wrong.json()).toMatchObject({
      error: { message: 'That password is not right.' },
    })
    const ok = await post(app, '/api/account/delete', { password: 'right' }, 'good-jwt')
    expect(ok.status).toBe(200)
    expect(remove).toHaveBeenLastCalledWith('user-1', { password: 'right' })
  })

  it('takes a new sign-in in place of a password, read from the token and not the body', async () => {
    const open = async (): Promise<UserSession> => ({
      userId: 'user-1',
      insertPhrase: async () => null,
      countPhrases: async () => 0,
    })
    const { app } = setup({ accounts: { delete: remove }, users: { open } })
    const body = { sessionId: 'session-new' }
    const old = await post(app, '/api/account/delete', body, tokenFor('session-old'))
    expect(old.status).toBe(400)
    expect(await old.json()).toMatchObject({
      error: { message: 'Sign in again, then delete your account within 5 minutes.' },
    })
    const fresh = await post(app, '/api/account/delete', {}, tokenFor('session-new'))
    expect(fresh.status).toBe(200)
  })

  it('needs a session before it asks the backend', async () => {
    remove.mockClear()
    const { app } = setup({ accounts: { delete: remove } })
    const body = { password: 'right', userId: 'someone-else' }
    expect((await post(app, '/api/account/delete', body)).status).toBe(401)
    expect((await post(app, '/api/account/delete', body, 'bad-jwt')).status).toBe(401)
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('a new sign-in as proof', () => {
  const now = Date.parse('2026-12-22T12:00:00Z')
  const sessions = [
    { id: 'old', createdAt: '2026-12-22T11:54:59Z' },
    { id: 'new', createdAt: '2026-12-22T11:55:01Z' },
    { id: 'undated' },
  ]

  it('counts only the session that asks, and only for five minutes', () => {
    expect(isFreshSignIn(sessions, 'new', now)).toBe(true)
    expect(isFreshSignIn(sessions, 'old', now)).toBe(false)
    expect(isFreshSignIn(sessions, 'undated', now)).toBe(false)
    expect(isFreshSignIn(sessions, 'unknown', now)).toBe(false)
    expect(isFreshSignIn([], '', now)).toBe(false)
  })

  it('reads no session from a token that has none', () => {
    expect(sessionIdOf('')).toBe('')
    expect(sessionIdOf('good-jwt')).toBe('')
    expect(sessionIdOf(`x.${Buffer.from('null').toString('base64url')}.x`)).toBe('')
  })
})
