import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type AppDeps } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { ApiError } from '../server/errors.ts'
import type { UserSession } from '../server/services/db.ts'
import { InMemoryUsageStore } from '../server/services/usage.ts'

const translation = {
  natural: 'こんにちは',
  literal: 'Hello',
  gloss: [{ word: 'こんにちは', reading: 'こんにちは', romaji: 'konnichiwa', meaning: 'hello' }],
}

function setup(overrides: Partial<AppDeps> = {}) {
  const insertPhrase = vi.fn(async () => ({ id: 'p1', created_at: '2026-12-16T00:00:00Z' }))
  const session: UserSession = { userId: 'user-1', insertPhrase }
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
      exampleCaps: { perUser: 4, total: 4, anonymous: 4 },
    },
    translate: vi.fn(async () => translation),
    speak: vi.fn(async () => ({ audioBase64: 'QUJD', voiceId: 'Kazuha' })),
    presignTranscribe: vi.fn(
      async () => 'wss://transcribestreaming.us-west-2.amazonaws.com:8443/x',
    ),
    usage: new InMemoryUsageStore(() => '2026-12-16'),
    users: { open },
    pingBackend: vi.fn(async () => 'ok' as const),
    ...overrides,
  }
  return { app: createApp(deps), deps, insertPhrase, open }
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
    expect(await res.json()).toEqual({ ok: true, backend: 'ok' })
  })

  it('fails with 503 when the backend ping fails', async () => {
    const { app } = setup({ pingBackend: vi.fn(async () => 'down' as const) })
    const res = await app.request('/api/health')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ ok: false, backend: 'down' })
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
      users: { open: async () => ({ userId: 'u', insertPhrase: async () => null }) },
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

  it('surfaces a Polly failure as 502', async () => {
    const { app } = setup({
      speak: vi.fn(async () => {
        throw new ApiError('speech_failed', 502, 'Could not generate the audio.')
      }),
    })
    const res = await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    expect(res.status).toBe(502)
    expect((await res.json()).error.code).toBe('speech_failed')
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

  it('refuses once the caller is already over their sentence cap', async () => {
    const { app } = setup()
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    const res = await post(app, '/api/transcribe-url', {})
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

  it('gives the slot back when speech fails', async () => {
    const speak = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('speech_failed', 502, 'down'))
      .mockResolvedValue({ audioBase64: 'QUJD', voiceId: 'Kazuha' })
    const { app } = setup({ speak })
    const payload = { english: 'Hi', targetLang: 'ja' }
    expect((await post(app, '/api/phrases', payload, 'good-jwt')).status).toBe(502)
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
    for (const index of [0, 1, 2]) {
      const res = await post(app, '/api/examples', { index, targetLang: 'ja' })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ id: null, saved: false, target_lang: 'ja' })
    }
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
  })

  it('uses the fixed English text, not anything the client sends', async () => {
    const { app, deps } = setup()
    const res = await post(app, '/api/examples', { index: 0, targetLang: 'es', english: 'evil' })
    expect(res.status).toBe(200)
    expect(deps.translate).toHaveBeenCalledWith(expect.not.stringContaining('evil'), 'es')
  })

  it('caches per instance: a repeat makes no model call', async () => {
    const { app, deps } = setup()
    await post(app, '/api/examples', { index: 1, targetLang: 'ja' })
    await post(app, '/api/examples', { index: 1, targetLang: 'ja' })
    await post(app, '/api/examples', { index: 1, targetLang: 'ja' })
    expect(deps.translate).toHaveBeenCalledOnce()
    expect(deps.speak).toHaveBeenCalledOnce()
  })

  it('serves cached examples after the example budget is spent', async () => {
    const { app } = setup()
    for (const index of [0, 1, 2]) await post(app, '/api/examples', { index, targetLang: 'ja' })
    await post(app, '/api/examples', { index: 0, targetLang: 'es' })
    expect((await post(app, '/api/examples', { index: 1, targetLang: 'es' })).status).toBe(429)
    expect((await post(app, '/api/examples', { index: 0, targetLang: 'ja' })).status).toBe(200)
  })

  it.each([
    [{ index: 3, targetLang: 'ja' }],
    [{ index: -1, targetLang: 'ja' }],
    [{ index: 0.5, targetLang: 'ja' }],
    [{ index: '0', targetLang: 'ja' }],
    [{ index: 0, targetLang: 'fr' }],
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
    expect((await post(app, '/api/examples', { index: 0, targetLang: 'ja' })).status).toBe(502)
    expect((await post(app, '/api/examples', { index: 0, targetLang: 'ja' })).status).toBe(200)
  })
})

describe('GET /api/usage', () => {
  const get = (app: ReturnType<typeof setup>['app'], jwt?: string) =>
    app.request('/api/usage', { headers: jwt ? { authorization: `Bearer ${jwt}` } : {} })

  it('reports sentences used and left for the signed-in user', async () => {
    const { app } = setup()
    expect(await (await get(app, 'good-jwt')).json()).toEqual({ used: 0, limit: 2, remaining: 2 })
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' }, 'good-jwt')
    expect(await (await get(app, 'good-jwt')).json()).toEqual({ used: 1, limit: 2, remaining: 1 })
  })

  it('requires a valid session', async () => {
    const { app } = setup()
    expect((await get(app)).status).toBe(401)
    expect((await get(app, 'bad')).status).toBe(401)
  })
})
