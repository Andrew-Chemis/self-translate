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

  it('reports the backend status without failing the health check', async () => {
    const { app } = setup({ pingBackend: vi.fn(async () => 'down' as const) })
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, backend: 'down' })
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
  it('returns a presigned URL without consuming quota', async () => {
    const { app } = setup()
    for (let i = 0; i < 5; i++) {
      const res = await post(app, '/api/transcribe-url', {})
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect((await res.json()).url).toMatch(/^wss:\/\/transcribestreaming\./)
    }
    expect((await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })).status).toBe(200)
  })

  it('refuses once the caller is already over their cap', async () => {
    const { app } = setup()
    await post(app, '/api/phrases', { english: 'Hi', targetLang: 'ja' })
    const res = await post(app, '/api/transcribe-url', {})
    expect(res.status).toBe(429)
  })

  it('reports presign failures as transcribe_unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = setup({
      presignTranscribe: vi.fn(async () => {
        throw new Error('no credentials')
      }),
    })
    const res = await post(app, '/api/transcribe-url', {})
    expect(res.status).toBe(502)
    expect((await res.json()).error.code).toBe('transcribe_unavailable')
  })

  it('rejects an invalid JWT', async () => {
    const { app } = setup()
    expect((await post(app, '/api/transcribe-url', {}, 'nope')).status).toBe(401)
  })
})
