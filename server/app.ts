import { Hono, type Context, type Next } from 'hono'
import pkg from '../package.json' with { type: 'json' }
import { bedrockRegion, type Caps, type ServerConfig } from './config.ts'
import { ApiError, describeProviderError, logProviderError } from './errors.ts'
import { estimateCostPerSentence } from './costs.ts'
import { clientIp, createDailyIpCap, createIpLimiter } from './rateLimit.ts'
import type {
  BackendStatus,
  ExampleStore,
  PhraseInsert,
  UserDbFactory,
  UserSession,
} from './services/db.ts'
import {
  DEFAULT_TRANSCRIBE_LANGUAGE,
  TRANSCRIBE_LANGUAGES,
  isTranscribeLanguage,
} from './services/transcribeUrl.ts'
import type { SpeechResult } from './services/speak.ts'
import {
  CAP_MESSAGES,
  type UsageDecision,
  type UsageKind,
  type UsageStore,
} from './services/usage.ts'
import { isLangCode, LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../shared/languages.ts'
import { alignTimings } from '../shared/align.ts'
import { findPhrase } from '../shared/phrases.ts'
import { parseGlossEntries } from './services/translate.ts'
import type {
  ApiErrorBody,
  CheckResult,
  CostsSummary,
  GlossEntry,
  PhraseResult,
  Translation,
  UsageSummary,
} from '../shared/types.ts'

export interface AppDeps {
  config: ServerConfig
  translate(english: string, lang: LangCode): Promise<Translation>
  speak(text: string, lang: LangCode): Promise<SpeechResult>
  presignTranscribe(languageCode: string): Promise<string>
  check(english: string, transcript: string, lang: LangCode): Promise<CheckResult>
  usage: UsageStore
  examples: ExampleStore
  users: UserDbFactory
  pingBackend(): Promise<BackendStatus>
  /** Clock for the per-IP limiter; tests inject one. */
  now?: () => number
}

const AUDIO_FAILED_WARNING =
  'The translation is ready, but the audio could not be made. Tap Retry audio to try again.'
export const HISTORY_FULL_MESSAGE =
  'History is full: delete some phrases to save new ones. Here is the result.'
const MAX_TRANSCRIPT_CHARS = 600
const MAX_NATURAL_CHARS = 600
const MAX_GLOSS_ENTRIES = 100

/** One structured line per cap hit: which counter and which cap, never who. */
function throwCap(kind: UsageKind, reason: NonNullable<UsageDecision['reason']>): never {
  console.warn(JSON.stringify({ event: 'cap_hit', kind, scope: reason }))
  throw new ApiError(`cap_${reason}`, 429, CAP_MESSAGES[reason])
}

/** Counts one use against the caps, or throws the cap's 429. */
async function charge(
  usage: AppDeps['usage'],
  owner: string | null,
  caps: Caps,
  kind: UsageKind,
  consume = true,
): Promise<void> {
  const d = await usage.check(owner, caps, consume, kind)
  if (!d.allowed && d.reason) throwCap(kind, d.reason)
}

function readGloss(value: unknown): GlossEntry[] | null {
  if (!Array.isArray(value) || value.length > MAX_GLOSS_ENTRIES) return null
  return parseGlossEntries(value)
}

function bearer(header: string | undefined): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? '')
  return m?.[1]?.trim() || null
}

const capsOf = (c: Caps) => ({ perUser: c.perUser, anonymous: c.anonymous, total: c.total })

const ipOf = (c: Context) =>
  clientIp(c.req.header('cloudfront-viewer-address'), c.req.header('x-forwarded-for'))

/** What the app runs on, read from config only: no paid call, no secret. */
export function healthDetails(config: ServerConfig) {
  return {
    version: pkg.version,
    services: {
      bedrock: { modelId: config.modelId, region: bedrockRegion() },
      polly: { voices: Object.values(LANGUAGES).map((l) => l.pollyVoiceId) },
      transcribe: { languages: [...TRANSCRIBE_LANGUAGES] },
    },
    caps: {
      sentences: capsOf(config.caps),
      transcribe: capsOf(config.presignCaps),
      checks: capsOf(config.checkCaps),
      examplesPerDay: config.exampleCaps.total,
    },
  }
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono()
  const limiter = createIpLimiter(deps.config.ipRequestsPerMinute, deps.now)
  const anonymousCheckCap = createDailyIpCap(deps.config.anonymousCheckPerIpDaily, deps.now)

  const limitByIp = async (c: Context, next: Next) => {
    if (!limiter.take(ipOf(c))) {
      throw new ApiError(
        'rate_limited',
        429,
        'Too many requests from your connection. Wait a minute and try again.',
      )
    }
    await next()
  }
  for (const path of [
    '/api/phrases',
    '/api/examples',
    '/api/transcribe-url',
    '/api/speech',
    '/api/check',
  ]) {
    app.use(path, limitByIp)
  }

  async function sessionFrom(authorization: string | undefined): Promise<UserSession | null> {
    const jwt = bearer(authorization)
    return jwt ? deps.users.open(jwt) : null
  }

  // A down backend answers 503 so the keep-alive workflow fails visibly.
  app.get('/api/health', async (c) => {
    const backend = await deps.pingBackend()
    return c.json(
      { ok: backend !== 'down', backend, ...healthDetails(deps.config) },
      backend === 'down' ? 503 : 200,
    )
  })

  /** Speech for a translation; a speech failure keeps the translation and flags the audio. */
  async function withAudio(
    english: string,
    lang: LangCode,
    translation: Translation,
  ): Promise<PhraseResult> {
    const base = {
      id: null,
      saved: false,
      target_lang: lang,
      english,
      natural: translation.natural,
      literal: translation.literal,
      gloss: translation.gloss,
    }
    let speech: SpeechResult
    try {
      speech = await deps.speak(translation.natural, lang)
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== 'speech_failed') throw err
      return {
        ...base,
        voice_id: LANGUAGES[lang].pollyVoiceId,
        audio_mp3: '',
        timings: null,
        audio_failed: true,
        warning: AUDIO_FAILED_WARNING,
      }
    }
    return {
      ...base,
      voice_id: speech.voiceId || LANGUAGES[lang].pollyVoiceId,
      audio_mp3: speech.audioBase64,
      timings: alignTimings(
        translation.natural,
        translation.gloss,
        speech.marks,
        speech.durationMs,
      ),
    }
  }

  /** Translate and speak one sentence; the caller has already paid for a slot. */
  async function runPipeline(english: string, lang: LangCode): Promise<PhraseResult> {
    return withAudio(english, lang, await deps.translate(english, lang))
  }

  /** A count that fails is treated as not full: RLS and the insert still decide. */
  async function historyIsFull(session: UserSession): Promise<boolean> {
    try {
      return (await session.countPhrases()) >= deps.config.maxSavedPhrases
    } catch {
      return false
    }
  }

  /** Saves a finished phrase to the signed-in user's history, or notes why it was not. */
  async function saveFor(session: UserSession | null, result: PhraseResult): Promise<void> {
    if (!session || result.audio_failed) return
    const row: PhraseInsert = {
      target_lang: result.target_lang,
      english: result.english,
      natural_text: result.natural,
      literal_text: result.literal,
      gloss: result.gloss,
      timings: result.timings,
      voice_id: result.voice_id,
      audio_mp3: result.audio_mp3,
    }
    const full = await historyIsFull(session)
    if (full) {
      result.warning = HISTORY_FULL_MESSAGE
      return
    }
    const saved = await session.insertPhrase(row)
    if (saved) {
      result.id = saved.id
      result.saved = true
    } else {
      result.warning = 'The phrase could not be saved to your history, but here is the result.'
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

  // Examples are the fixed catalogue in shared/phrases.ts, cached by phrase id per server instance.
  const exampleCache = new Map<string, Promise<PhraseResult>>()

  app.get('/api/config', (c) => {
    c.header('Cache-Control', 'public, max-age=300')
    return c.json({ url: deps.config.backendUrl, publishableKey: deps.config.publishableKey })
  })

  app.post('/api/transcribe-url', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { language?: unknown } | null
    const language = body?.language === undefined ? DEFAULT_TRANSCRIBE_LANGUAGE : body.language
    if (!isTranscribeLanguage(language)) {
      throw new ApiError('bad_request', 400, 'Unsupported recognition language.')
    }
    const session = await sessionFrom(c.req.header('authorization'))
    const owner = session?.userId ?? null
    // Recording is pointless for someone who cannot translate afterwards.
    await charge(deps.usage, owner, deps.config.caps, 'sentence', false)
    await charge(deps.usage, owner, deps.config.presignCaps, 'presign')
    try {
      const url = await deps.presignTranscribe(language)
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
      phraseId?: unknown
      targetLang?: unknown
    } | null
    if (!isLangCode(body?.targetLang)) {
      throw new ApiError('bad_request', 400, 'Unsupported target language.')
    }
    const lang = body.targetLang
    const phrase = findPhrase(body.phraseId)
    if (!phrase) throw new ApiError('bad_request', 400, 'Unknown example.')
    const key = `${lang}:${phrase.id}`
    c.header('Cache-Control', 'no-store')

    const cached = exampleCache.get(key)
    if (cached) return c.json(await cached)

    const pending = loadExample(lang, phrase.id, phrase.english)
    exampleCache.set(key, pending)
    try {
      const result = await pending
      // A translation without audio is not worth keeping for every later visitor.
      if (result.audio_failed) exampleCache.delete(key)
      return c.json(result)
    } catch (err) {
      exampleCache.delete(key)
      throw err
    }
  })

  /** Stored example, else a fresh one that spends the examples' own budget, never the anonymous cap. */
  async function loadExample(
    lang: LangCode,
    phraseId: string,
    english: string,
  ): Promise<PhraseResult> {
    const stored = await deps.examples.get(lang, phraseId)
    if (stored) return stored
    await charge(deps.usage, null, deps.config.exampleCaps, 'example')
    let result: PhraseResult
    try {
      result = await runPipeline(english, lang)
    } catch (err) {
      await refundUnlessRefused(null, 'example', err)
      throw err
    }
    if (result.audio_failed) {
      await deps.usage.refund(null, 'example')
    } else {
      await deps.examples.put(lang, phraseId, result)
    }
    return result
  }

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
    await charge(deps.usage, session?.userId ?? null, deps.config.caps, 'sentence')

    const owner = session?.userId ?? null
    let result: PhraseResult
    try {
      result = await runPipeline(english, lang)
    } catch (err) {
      await refundUnlessRefused(owner, 'sentence', err)
      throw err
    }

    await saveFor(session, result)
    return c.json(result)
  })

  // Retry the audio of a translation whose speech failed; it costs one sentence slot, given
  // back if the audio fails again.
  app.post('/api/speech', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const english = typeof body?.english === 'string' ? body.english.trim() : ''
    const natural = typeof body?.natural === 'string' ? body.natural.trim() : ''
    const literal = typeof body?.literal === 'string' ? body.literal : ''
    const gloss = readGloss(body?.gloss)
    if (
      !english ||
      english.length > MAX_ENGLISH_CHARS ||
      !natural ||
      natural.length > MAX_NATURAL_CHARS ||
      literal.length > 2 * MAX_NATURAL_CHARS ||
      !gloss ||
      !isLangCode(body?.targetLang)
    ) {
      throw new ApiError('bad_request', 400, 'That phrase cannot be spoken.')
    }
    const lang = body.targetLang
    const session = await sessionFrom(c.req.header('authorization'))
    const owner = session?.userId ?? null
    await charge(deps.usage, owner, deps.config.caps, 'sentence')

    const result = await withAudio(english, lang, { natural, literal, gloss }).catch(
      async (err: unknown) => {
        await refundUnlessRefused(owner, 'sentence', err)
        throw err
      },
    )
    if (result.audio_failed) {
      await deps.usage.refund(owner, 'sentence')
      throw new ApiError('speech_failed', 502, 'Could not generate the audio. Try again.')
    }
    await saveFor(session, result)
    return c.json(result)
  })

  // The meaning check for Say it: one small model call, counted on its own `check` counter.
  app.post('/api/check', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const english = typeof body?.english === 'string' ? body.english.trim() : ''
    const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : ''
    if (!english || english.length > MAX_ENGLISH_CHARS) {
      throw new ApiError(
        'bad_request',
        400,
        `Keep the prompt under ${MAX_ENGLISH_CHARS} characters.`,
      )
    }
    if (!transcript || transcript.length > MAX_TRANSCRIPT_CHARS) {
      throw new ApiError('bad_request', 400, 'There is nothing to check. Say the sentence again.')
    }
    if (!isLangCode(body?.lang)) {
      throw new ApiError('bad_request', 400, 'Unsupported target language.')
    }
    const lang = body.lang
    const session = await sessionFrom(c.req.header('authorization'))
    const owner = session?.userId ?? null
    if (!session && !anonymousCheckCap.take(ipOf(c))) {
      console.warn(JSON.stringify({ event: 'cap_hit', kind: 'check', scope: 'ip' }))
      throw new ApiError(
        'cap_ip',
        429,
        'You have used the free checks for today from this connection. Sign in or try again tomorrow.',
      )
    }
    await charge(deps.usage, owner, deps.config.checkCaps, 'check')
    try {
      const result = await deps.check(english, transcript, lang)
      c.header('Cache-Control', 'no-store')
      return c.json(result)
    } catch (err) {
      await refundUnlessRefused(owner, 'check', err)
      throw err
    }
  })

  app.get('/api/costs', async (c) => {
    const totals = await deps.usage.totalsToday()
    const { caps, presignCaps, exampleCaps, checkCaps } = deps.config
    const body: CostsSummary = {
      day: new Date((deps.now ?? Date.now)()).toISOString().slice(0, 10),
      today: {
        sentences: totals.sentence,
        recordings: totals.presign,
        examples: totals.example,
        checks: totals.check,
      },
      limits: {
        sentencesPerUser: caps.perUser,
        sentencesAnonymous: caps.anonymous,
        sentencesTotal: caps.total,
        recordingsTotal: presignCaps.total,
        examplesTotal: exampleCaps.total,
        checksTotal: checkCaps.total,
      },
      estimate: estimateCostPerSentence(deps.config.modelId),
    }
    c.header('Cache-Control', 'public, max-age=30')
    return c.json(body)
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
