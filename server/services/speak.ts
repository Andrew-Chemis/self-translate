import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { ApiError, logProviderError } from '../errors.ts'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { parseSpeechMarks, type SpeechMark } from '../../shared/align.ts'
import { mp3DurationMs } from './mp3.ts'

export interface SpeechResult {
  /** Base64-encoded MP3. */
  audioBase64: string
  voiceId: string
  /** Word marks for the same text, or null when the marks call failed or returned none. */
  marks: SpeechMark[] | null
  durationMs: number
}

/** Used only when the MP3 header cannot be read: Polly neural MP3 is about 48 kbps. */
const FALLBACK_BYTES_PER_MS = 6

export interface PollyLike {
  send(command: SynthesizeSpeechCommand): Promise<{
    AudioStream?: { transformToByteArray(): Promise<Uint8Array> }
  }>
}

/** A slow Polly call must fail well inside the 60 s function limit so the slot is refunded. */
export const POLLY_REQUEST_TIMEOUT_MS = 10_000

export function pollyClientConfig(region: string) {
  return {
    region,
    maxAttempts: 2,
    requestHandler: {
      requestTimeout: POLLY_REQUEST_TIMEOUT_MS,
      connectionTimeout: 3_000,
    },
  }
}

export function createPolly(region: string): PollyLike {
  return new PollyClient(pollyClientConfig(region)) as unknown as PollyLike
}

export function buildMarksInput(text: string, lang: LangCode) {
  const { OutputFormat: _format, ...rest } = buildSynthesizeInput(text, lang)
  return { ...rest, OutputFormat: 'json' as const, SpeechMarkTypes: ['word' as const] }
}

export function buildSynthesizeInput(text: string, lang: LangCode) {
  const l = LANGUAGES[lang]
  return {
    Engine: 'neural' as const,
    OutputFormat: 'mp3' as const,
    TextType: 'text' as const,
    VoiceId: l.pollyVoiceId as never,
    LanguageCode: l.pollyLanguageCode as never,
    Text: text,
  }
}

const TRANSIENT_CODES = new Set([
  'ERR_HTTP2_SESSION_ERROR',
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
])
const TRANSIENT_NAMES = new Set(['TimeoutError', 'RequestTimeout', 'RequestTimeoutException'])
const TRANSIENT_MESSAGE = /socket hang up|timed? ?out|ECONNRESET|HTTP2 session/i
const RETRY_DELAY_MS = 150

/** A dropped connection or a timeout, as seen on a cold instance; the provider never answered. */
export function isTransientNetworkError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== 'object' || depth > 3) return false
  const e = err as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown }
  if (typeof e.code === 'string' && TRANSIENT_CODES.has(e.code)) return true
  if (typeof e.name === 'string' && TRANSIENT_NAMES.has(e.name)) return true
  if (typeof e.message === 'string' && TRANSIENT_MESSAGE.test(e.message)) return true
  return isTransientNetworkError(e.cause, depth + 1)
}

async function speakOnce(polly: PollyLike, text: string, lang: LangCode): Promise<SpeechResult> {
  const input = buildSynthesizeInput(text, lang)
  const [bytes, marks] = await Promise.all([
    polly.send(new SynthesizeSpeechCommand(input)).then((res) => {
      if (!res.AudioStream) throw new Error('Polly returned no AudioStream')
      return res.AudioStream.transformToByteArray()
    }),
    fetchMarks(polly, text, lang),
  ])
  return {
    audioBase64: Buffer.from(bytes).toString('base64'),
    voiceId: input.VoiceId,
    marks,
    durationMs: mp3DurationMs(bytes) ?? Math.round(bytes.length / FALLBACK_BYTES_PER_MS),
  }
}

/** The whole call runs once more after a transient network error, never after a provider error. */
export async function speak(polly: PollyLike, text: string, lang: LangCode): Promise<SpeechResult> {
  try {
    try {
      return await speakOnce(polly, text, lang)
    } catch (err) {
      if (!isTransientNetworkError(err)) throw err
      logProviderError('speak-retry', err)
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
      return await speakOnce(polly, text, lang)
    }
  } catch (err) {
    logProviderError('speak', err)
    throw new ApiError('speech_failed', 502, 'Could not generate the audio. Try again.')
  }
}

/** A second call for the same text, voice and engine. Failing here only costs the word timings. */
async function fetchMarks(
  polly: PollyLike,
  text: string,
  lang: LangCode,
): Promise<SpeechMark[] | null> {
  try {
    const res = await polly.send(new SynthesizeSpeechCommand(buildMarksInput(text, lang)))
    if (!res.AudioStream) return null
    const raw = new TextDecoder().decode(await res.AudioStream.transformToByteArray())
    const marks = parseSpeechMarks(raw)
    return marks.length > 0 ? marks : null
  } catch (err) {
    logProviderError('speak-marks', err)
    return null
  }
}
