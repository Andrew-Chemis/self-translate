import { Hono } from 'hono'
import type { ServerConfig } from './config.ts'
import { ApiError, describeProviderError, logProviderError } from './errors.ts'
import type { BackendStatus, PhraseInsert, UserDbFactory, UserSession } from './services/db.ts'
import type { SpeechResult } from './services/speak.ts'
import { CAP_MESSAGES, type UsageKind, type UsageStore } from './services/usage.ts'
import { isLangCode, LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../shared/languages.ts'
import type { ApiErrorBody, PhraseResult, Translation, UsageSummary } from '../shared/types.ts'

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

  // A down backend answers 503 so the keep-alive workflow fails visibly.
  app.get('/api/health', async (c) => {
    const backend = await deps.pingBackend()
    return c.json({ ok: backend !== 'down', backend }, backend === 'down' ? 503 : 200)
  })

  /** Translate and speak one sentence; the caller has already paid for a slot. */
  async function runPipeline(english: string, lang: LangCode): Promise<PhraseResult> {
    const translation = await deps.translate(english, lang)
    const speech = await deps.speak(translation.natural, lang)
    return {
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
  }

  /** A refused sentence still cost a model call, so only other failures give the slot back. */
  async function refundUnlessRefused(
    owner: string | null,
    kind: UsageKind,
    err: unknown,
  ): Promise<void> {
    if (err instanceof ApiError && err.code === 'refused') return
    await deps.usage.refund(owner, kind)
  }

  // Examples are the fixed list in shared/languages.ts, cached per server instance.
  const exampleCache = new Map<string, Promise<PhraseResult>>()

  app.get('/api/config', (c) => {
    c.header('Cache-Control', 'public, max-age=300')
    return c.json({ url: deps.config.backendUrl, publishableKey: deps.config.publishableKey })
  })

  app.post('/api/transcribe-url', async (c) => {
    const session = await sessionFrom(c.req.header('authorization'))
    const owner = session?.userId ?? null
    // Recording is pointless for someone who cannot translate afterwards.
    const sentence = await deps.usage.check(owner, deps.config.caps, false)
    if (!sentence.allowed && sentence.reason) {
      throw new ApiError(`cap_${sentence.reason}`, 429, CAP_MESSAGES[sentence.reason])
    }
    const decision = await deps.usage.check(owner, deps.config.presignCaps, true, 'presign')
    if (!decision.allowed && decision.reason) {
      throw new ApiError(`cap_${decision.reason}`, 429, CAP_MESSAGES[decision.reason])
    }
    try {
      const url = await deps.presignTranscribe()
      c.header('Cache-Control', 'no-store')
      return c.json({ url, expiresInSeconds: deps.config.presignExpirySeconds })
    } catch (err) {
      logProviderError('transcribe-url', err)
      await deps.usage.refund(owner, 'presign')
      throw new ApiError(
        'transcribe_unavailable',
        502,
        'Speech recognition is unavailable right now. You can type the sentence instead.',
      )
    }
  })

  app.post('/api/examples', async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      index?: unknown
      targetLang?: unknown
    } | null
    if (!isLangCode(body?.targetLang)) {
      throw new ApiError('bad_request', 400, 'Unsupported target language.')
    }
    const lang = body.targetLang
    const examples = LANGUAGES[lang].examples
    const index = body.index
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= examples.length
    ) {
      throw new ApiError('bad_request', 400, 'Unknown example.')
    }
    const english = examples[index] as string
    const key = `${lang}:${index}`
    c.header('Cache-Control', 'no-store')

    const cached = exampleCache.get(key)
    if (cached) return c.json(await cached)

    // A miss spends the examples' own small budget, never the anonymous sentence cap.
    const decision = await deps.usage.check(null, deps.config.exampleCaps, true, 'example')
    if (!decision.allowed && decision.reason) {
      throw new ApiError(`cap_${decision.reason}`, 429, CAP_MESSAGES[decision.reason])
    }
    const pending = runPipeline(english, lang)
    exampleCache.set(key, pending)
    try {
      return c.json(await pending)
    } catch (err) {
      exampleCache.delete(key)
      await refundUnlessRefused(null, 'example', err)
      throw err
    }
  })

  app.get('/api/usage', async (c) => {
    const session = await sessionFrom(c.req.header('authorization'))
    if (!session) throw new ApiError('unauthorized', 401, 'Sign in to see your daily usage.')
    const limit = deps.config.caps.perUser
    const used = await deps.usage.usedToday(session.userId)
    const body: UsageSummary = { used, limit, remaining: Math.max(0, limit - used) }
    c.header('Cache-Control', 'no-store')
    return c.json(body)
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

    const owner = session?.userId ?? null
    let result: PhraseResult
    try {
      result = await runPipeline(english, lang)
    } catch (err) {
      await refundUnlessRefused(owner, 'sentence', err)
      throw err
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
    console.error('[unhandled]', JSON.stringify(describeProviderError(err)))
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
