import { Hono, type Context, type Next } from 'hono'
import pkg from '../package.json' with { type: 'json' }
import { bedrockRegion, type Caps, type ServerConfig } from './config.ts'
import { ApiError, describeProviderError, logProviderError } from './errors.ts'
import { estimateCostPerSentence, estimateSpendToday } from './costs.ts'
import { createPipeline } from './pipeline.ts'
import { charge, throwCap, withQuota } from './quota.ts'
import { clientIp, createDailyIpCap, createIpLimiter } from './rateLimit.ts'
import { langFrom, readBody, str } from './request.ts'
import { registerExamples } from './routes/examples.ts'
import { sessionIdOf, type Accounts } from './services/account.ts'
import type { BackendStatus, ExampleStore, UserDbFactory, UserSession } from './services/db.ts'
import {
  DEFAULT_TRANSCRIBE_LANGUAGE,
  TRANSCRIBE_LANGUAGES,
  isTranscribeLanguage,
} from './services/transcribeUrl.ts'
import type { SpeechResult } from './services/speak.ts'
import type { UsageStore } from './services/usage.ts'
import { isFinalCall, type ProofModelOutput } from './services/proof.ts'
import { readProofInput } from './routes/proof.ts'
import { utcDay } from './time.ts'
import { API_CSP, SECURITY_HEADERS } from '../shared/securityHeaders.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'
import {
  isLangCode,
  LANGUAGES,
  MAX_ENGLISH_CHARS,
  MAX_GLOSS_ENTRIES,
  MAX_LITERAL_CHARS,
  MAX_NATURAL_CHARS,
  type LangCode,
} from '../shared/languages.ts'
import { parseGlossEntries } from './services/translate.ts'
import type { ProofTurnInput, ProofTurnResult } from '../shared/proof.ts'
import type {
  ApiErrorBody,
  CheckResult,
  CostsSummary,
  GlossEntry,
  Meaning,
  Translation,
  UsageSummary,
} from '../shared/types.ts'

export interface AppDeps {
  config: ServerConfig
  translate(english: string, lang: LangCode): Promise<Translation>
  speak(text: string, lang: LangCode): Promise<SpeechResult>
  /** What something said in the target language means; no audio. */
  meaning(text: string, lang: LangCode): Promise<Meaning>
  presignTranscribe(languageCode: string): Promise<string>
  check(english: string, transcript: string, lang: LangCode): Promise<CheckResult>
  /** One role-play line and which target words the learner's reply used. */
  proofTurn(input: ProofTurnInput): Promise<ProofModelOutput>
  usage: UsageStore
  examples: ExampleStore
  users: UserDbFactory
  accounts: Accounts
  pingBackend(): Promise<BackendStatus>
  /** Clock for the per-IP limiter; tests inject one. */
  now?: () => number
}

/** The short git SHA baked in by scripts/build-server.mjs; unbundled runs (tests, dev) report `dev`. */
declare const BUILD_COMMIT: string | undefined
const COMMIT = typeof BUILD_COMMIT === 'string' ? BUILD_COMMIT : 'dev'

const MAX_TRANSCRIPT_CHARS = 600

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
function healthDetails(config: ServerConfig) {
  const estimate = estimateCostPerSentence(config.modelId)
  return {
    version: pkg.version,
    commit: COMMIT,
    phrases: SAMPLE_PHRASES.length,
    estimate: {
      modelId: estimate.modelId,
      perSentenceUsd: estimate.perSentenceUsd,
      priceDate: estimate.priceDate,
    },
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
  app.use('*', async (c, next) => {
    await next()
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.header(name, value)
    c.header('Content-Security-Policy', API_CSP)
  })

  const limiter = createIpLimiter(deps.config.ipRequestsPerMinute, deps.now)
  /** The daily caps of each paid call, and how much of the visitors' pool one connection may use. */
  const meters = {
    sentence: {
      caps: deps.config.caps,
      ipCap: createDailyIpCap(deps.config.anonymousSentencePerIpDaily, deps.now),
    },
    check: {
      caps: deps.config.checkCaps,
      ipCap: createDailyIpCap(deps.config.anonymousCheckPerIpDaily, deps.now),
    },
    proof: {
      caps: deps.config.proofCaps,
      ipCap: createDailyIpCap(deps.config.anonymousProofPerIpDaily, deps.now),
    },
  }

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
    '/api/example-previews',
    '/api/transcribe-url',
    '/api/speech',
    '/api/check',
    '/api/proof/turn',
    '/api/account/delete',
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

  async function identify(c: Context) {
    const session = await sessionFrom(c.req.header('authorization'))
    return { session, owner: session?.userId ?? null, ip: ipOf(c) }
  }

  const pipeline = createPipeline(deps)

  /**
   * A model call that counts one slot of `kind`: an anonymous visitor also takes one of their
   * per-IP daily uses first, given back when the call fails. A refusal keeps it, because it still
   * cost a model call.
   */
  async function metered<T>(
    { owner, ip }: Awaited<ReturnType<typeof identify>>,
    kind: keyof typeof meters,
    work: () => Promise<T>,
  ): Promise<T> {
    const { caps, ipCap } = meters[kind]
    if (!owner && !ipCap.take(ip)) throwCap(kind, 'ip')
    try {
      return await withQuota(deps.usage, { owner, caps, kind }, work)
    } catch (err) {
      if (!owner && !(err instanceof ApiError && err.code === 'refused')) ipCap.refund(ip)
      throw err
    }
  }

  app.get('/api/config', (c) => {
    c.header('Cache-Control', 'public, max-age=300')
    return c.json({ url: deps.config.backendUrl, publishableKey: deps.config.publishableKey })
  })

  app.post('/api/transcribe-url', async (c) => {
    const body = await readBody(c)
    const language = body.language === undefined ? DEFAULT_TRANSCRIBE_LANGUAGE : body.language
    if (!isTranscribeLanguage(language)) {
      throw new ApiError('bad_request', 400, 'Unsupported recognition language.')
    }
    const { owner } = await identify(c)
    // A recording made to be translated is pointless with no sentence left; one made for a check
    // has the check's own caps.
    if (body.sentence === true) {
      await charge(
        deps.usage,
        { owner, caps: deps.config.caps, kind: 'sentence' },
        { consume: false },
      )
    }
    const url = await withQuota(
      deps.usage,
      { owner, caps: deps.config.presignCaps, kind: 'presign' },
      async () => {
        try {
          return await deps.presignTranscribe(language)
        } catch (err) {
          logProviderError('transcribe-url', err)
          throw new ApiError(
            'transcribe_unavailable',
            502,
            'Speech recognition is unavailable right now. You can type the sentence instead.',
          )
        }
      },
    )
    c.header('Cache-Control', 'no-store')
    return c.json({ url, expiresInSeconds: deps.config.presignExpirySeconds })
  })

  registerExamples(app, deps, pipeline)

  app.get('/api/usage', async (c) => {
    const { session } = await identify(c)
    if (!session) throw new ApiError('unauthorized', 401, 'Sign in to see your daily usage.')
    const limit = deps.config.caps.perUser
    const used = await deps.usage.usedToday(session.userId)
    const body: UsageSummary = { used, limit, remaining: Math.max(0, limit - used) }
    c.header('Cache-Control', 'no-store')
    return c.json(body)
  })

  // A password or a sign-in from the last few minutes, so an unlocked phone is not enough to delete
  // an account.
  app.post('/api/account/delete', async (c) => {
    const body = await readBody(c)
    const { session } = await identify(c)
    if (!session) throw new ApiError('unauthorized', 401, 'Sign in to delete your account.')
    const password = typeof body.password === 'string' ? body.password : ''
    const proof = password
      ? { password }
      : { sessionId: sessionIdOf(bearer(c.req.header('authorization')) ?? '') }
    if (!(await deps.accounts.delete(session.userId, proof))) {
      throw new ApiError(
        'bad_request',
        400,
        password
          ? 'That password is not right.'
          : 'Sign in again, then delete your account within 5 minutes.',
      )
    }
    c.header('Cache-Control', 'no-store')
    return c.json({ deleted: true })
  })

  app.post('/api/phrases', async (c) => {
    const body = await readBody(c)
    if (body.heard !== undefined) return heardMeaning(c, body)
    const english = str(body, 'english')
    if (!english) throw new ApiError('bad_request', 400, 'Say or type an English sentence first.')
    if (english.length > MAX_ENGLISH_CHARS) {
      throw new ApiError('bad_request', 400, `Keep it under ${MAX_ENGLISH_CHARS} characters.`)
    }
    const lang = langFrom(body.targetLang)

    const caller = await identify(c)
    const result = await metered(caller, 'sentence', () => pipeline.runPipeline(english, lang))
    await pipeline.saveFor(caller.session, result)
    return c.json(result)
  })

  /**
   * The other direction: what the learner said in the target language. It counts one `sentence`
   * slot like any translation; no audio is made and nothing is saved until the learner says yes.
   */
  async function heardMeaning(c: Context, body: Record<string, unknown>) {
    const heard = str(body, 'heard')
    const lang = langFrom(body.targetLang)
    if (!heard) {
      throw new ApiError(
        'bad_request',
        400,
        `Say or type a ${LANGUAGES[lang].label} sentence first.`,
      )
    }
    if (heard.length > MAX_ENGLISH_CHARS) {
      throw new ApiError('bad_request', 400, `Keep it under ${MAX_ENGLISH_CHARS} characters.`)
    }
    const result = await metered(await identify(c), 'sentence', () => deps.meaning(heard, lang))
    c.header('Cache-Control', 'no-store')
    return c.json(result)
  }

  // Retry the audio of a translation whose speech failed; it costs one sentence slot, given
  // back if the audio fails again.
  app.post('/api/speech', async (c) => {
    const body = await readBody(c)
    const english = str(body, 'english')
    const natural = str(body, 'natural')
    const literal = typeof body.literal === 'string' ? body.literal : ''
    const gloss = readGloss(body.gloss)
    if (
      !english ||
      english.length > MAX_ENGLISH_CHARS ||
      !natural ||
      natural.length > MAX_NATURAL_CHARS ||
      literal.length > MAX_LITERAL_CHARS ||
      !gloss ||
      !isLangCode(body.targetLang)
    ) {
      throw new ApiError('bad_request', 400, 'That phrase cannot be spoken.')
    }
    const lang = body.targetLang
    const caller = await identify(c)
    const result = await metered(caller, 'sentence', async () => {
      const spoken = await pipeline.withAudio(english, lang, { natural, literal, gloss })
      if (spoken.audio_failed) {
        throw new ApiError('speech_failed', 502, 'Could not generate the audio. Try again.')
      }
      return spoken
    })
    await pipeline.saveFor(caller.session, result)
    return c.json(result)
  })

  // The meaning check for Say it: one small model call, counted on its own `check` counter.
  app.post('/api/check', async (c) => {
    const body = await readBody(c)
    const english = str(body, 'english')
    const transcript = str(body, 'transcript')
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
    const lang = langFrom(body.lang)
    const result = await metered(await identify(c), 'check', () =>
      deps.check(english, transcript, lang),
    )
    c.header('Cache-Control', 'no-store')
    return c.json(result)
  })

  // One turn of the weekly proof: the partner's next line and its speech, one model call and one
  // Polly call. Each call counts one `proof` slot; a proof is four calls.
  app.post('/api/proof/turn', async (c) => {
    const input = readProofInput(await readBody(c))
    const result = await metered(await identify(c), 'proof', () => runProofTurn(input))
    c.header('Cache-Control', 'no-store')
    return c.json(result)
  })

  async function runProofTurn(input: ProofTurnInput): Promise<ProofTurnResult> {
    const model = await deps.proofTurn(input)
    const fallbackVoice = LANGUAGES[input.lang].pollyVoiceId
    const base = {
      line: model.line,
      reading: model.reading,
      romaji: model.romaji,
      english: model.english,
      used: model.used,
      missed: model.missed,
      final: isFinalCall(input),
      timings: null,
    }
    try {
      const speech = await deps.speak(model.line, input.lang)
      return {
        ...base,
        audio_mp3: speech.audioBase64,
        voice_id: speech.voiceId || fallbackVoice,
      }
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== 'speech_failed') throw err
      return {
        ...base,
        audio_mp3: '',
        voice_id: fallbackVoice,
        audio_failed: true,
      }
    }
  }

  app.get('/api/costs', async (c) => {
    const totals = await deps.usage.totalsToday()
    const { caps, presignCaps, exampleCaps, checkCaps, proofCaps } = deps.config
    const body: CostsSummary = {
      day: utcDay((deps.now ?? Date.now)()),
      today: {
        sentences: totals.sentence,
        recordings: totals.presign,
        examples: totals.example,
        checks: totals.check,
        proofs: totals.proof,
      },
      limits: {
        sentencesPerUser: caps.perUser,
        sentencesAnonymous: caps.anonymous,
        sentencesTotal: caps.total,
        recordingsTotal: presignCaps.total,
        examplesTotal: exampleCaps.total,
        checksTotal: checkCaps.total,
        proofsTotal: proofCaps.total,
      },
      todayUsd: estimateSpendToday(
        {
          sentences: totals.sentence,
          checks: totals.check,
          proofs: totals.proof,
          examples: totals.example,
        },
        deps.config.modelId,
      ),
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
