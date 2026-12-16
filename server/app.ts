import { Hono } from 'hono'
import type { ServerConfig } from './config.ts'
import { ApiError } from './errors.ts'
import type { BackendStatus, PhraseInsert, UserDbFactory, UserSession } from './services/db.ts'
import type { SpeechResult } from './services/speak.ts'
import { CAP_MESSAGES, type UsageStore } from './services/usage.ts'
import { isLangCode, LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../shared/languages.ts'
import type { ApiErrorBody, PhraseResult, Translation } from '../shared/types.ts'

export interface AppDeps {
  config: ServerConfig
  translate(english: string, lang: LangCode): Promise<Translation>
  speak(text: string, lang: LangCode): Promise<SpeechResult>
  presignTranscribe(): Promise<string>
  usage: UsageStore
  users: UserDbFactory
  pingBackend(): Promise<BackendStatus>
}

function bearer(header: string | undefined): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? '')
  return m?.[1]?.trim() || null
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  async function sessionFrom(authorization: string | undefined): Promise<UserSession | null> {
    const jwt = bearer(authorization)
    return jwt ? deps.users.open(jwt) : null
  }

  app.get('/api/health', async (c) => c.json({ ok: true, backend: await deps.pingBackend() }))

  app.get('/api/config', (c) => {
    c.header('Cache-Control', 'public, max-age=300')
    return c.json({ url: deps.config.backendUrl, publishableKey: deps.config.publishableKey })
  })

  app.post('/api/transcribe-url', async (c) => {
    const session = await sessionFrom(c.req.header('authorization'))
    const decision = await deps.usage.check(session?.userId ?? null, deps.config.caps, false)
    if (!decision.allowed && decision.reason) {
      throw new ApiError(`cap_${decision.reason}`, 429, CAP_MESSAGES[decision.reason])
    }
    try {
      const url = await deps.presignTranscribe()
      c.header('Cache-Control', 'no-store')
      return c.json({ url, expiresInSeconds: deps.config.presignExpirySeconds })
    } catch (err) {
      console.error('[transcribe-url] presign failed', (err as Error).message)
      throw new ApiError(
        'transcribe_unavailable',
        502,
        'Speech recognition is unavailable right now. You can type the sentence instead.',
      )
    }
  })

  app.post('/api/phrases', async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      english?: unknown
      targetLang?: unknown
    } | null
    const english = typeof body?.english === 'string' ? body.english.trim() : ''
    if (!english) throw new ApiError('bad_request', 400, 'Say or type an English sentence first.')
    if (english.length > MAX_ENGLISH_CHARS) {
      throw new ApiError('bad_request', 400, `Keep it under ${MAX_ENGLISH_CHARS} characters.`)
    }
    if (!isLangCode(body?.targetLang)) {
      throw new ApiError('bad_request', 400, 'Unsupported target language.')
    }
    const lang = body.targetLang

    const session = await sessionFrom(c.req.header('authorization'))
    const decision = await deps.usage.check(session?.userId ?? null, deps.config.caps, true)
    if (!decision.allowed && decision.reason) {
      throw new ApiError(`cap_${decision.reason}`, 429, CAP_MESSAGES[decision.reason])
    }

    const translation = await deps.translate(english, lang)
    const speech = await deps.speak(translation.natural, lang)

    const result: PhraseResult = {
      id: null,
      saved: false,
      target_lang: lang,
      english,
      natural: translation.natural,
      literal: translation.literal,
      gloss: translation.gloss,
      voice_id: speech.voiceId || LANGUAGES[lang].pollyVoiceId,
      audio_mp3: speech.audioBase64,
    }

    if (session) {
      const row: PhraseInsert = {
        target_lang: result.target_lang,
        english: result.english,
        natural_text: result.natural,
        literal_text: result.literal,
        gloss: result.gloss,
        voice_id: result.voice_id,
        audio_mp3: result.audio_mp3,
      }
      const saved = await session.insertPhrase(row)
      if (saved) {
        result.id = saved.id
        result.saved = true
      } else {
        result.warning = 'The phrase could not be saved to your history, but here is the result.'
      }
    }
    return c.json(result)
  })

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      const body: ApiErrorBody = { error: { code: err.code, message: err.message } }
      return c.json(body, err.status)
    }
    console.error('[unhandled]', err)
    const body: ApiErrorBody = {
      error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' },
    }
    return c.json(body, 500)
  })

  app.notFound((c) => {
    const body: ApiErrorBody = { error: { code: 'bad_request', message: 'Not found.' } }
    return c.json(body, 404)
  })

  return app
}
