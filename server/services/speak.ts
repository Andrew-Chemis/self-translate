import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { NodeHttpHandler } from '@smithy/node-http-handler'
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
  send(
    command: SynthesizeSpeechCommand,
    options?: { abortSignal?: AbortSignal },
  ): Promise<{
    AudioStream?: { transformToByteArray(): Promise<Uint8Array> }
  }>
}

/** One attempt gives up after this; with `maxAttempts` 3 the SDK stays near the speak deadline. */
export const POLLY_REQUEST_TIMEOUT_MS = 8_000

export const POLLY_CONNECTION_TIMEOUT_MS = 3_000

/**
 * HTTP/1.1, not the client's HTTP/2 default: on a shared HTTP/2 session one aborted or failed
 * stream tore down the session for every concurrent call (53 of 64 warm-up calls failed with
 * ERR_HTTP2_SESSION_ERROR on 2026-12-17).
 */
export function pollyClientConfig(region: string) {
  return {
    region,
    maxAttempts: 3,
    requestHandler: new NodeHttpHandler({
      requestTimeout: POLLY_REQUEST_TIMEOUT_MS,
      connectionTimeout: POLLY_CONNECTION_TIMEOUT_MS,
    }),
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

/** Hard ceiling for one speak call, audio and marks together, inside the 60 s function limit. */
export const SPEAK_DEADLINE_MS = 25_000

/** The audio call. Its failure fails the request; the SDK already retried the network. */
async function fetchAudio(
  polly: PollyLike,
  input: ReturnType<typeof buildSynthesizeInput>,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const res = await polly.send(new SynthesizeSpeechCommand(input), { abortSignal: signal })
  if (!res.AudioStream) throw new Error('Polly returned no AudioStream')
  return res.AudioStream.transformToByteArray()
}

/**
 * Audio and marks run independently and at the same time: a marks failure never re-runs the audio
 * call, and retries are the SDK's (`maxAttempts`). Past the deadline the audio call fails the
 * request and the marks call just yields null.
 */
export async function speak(
  polly: PollyLike,
  text: string,
  lang: LangCode,
  deadlineMs = SPEAK_DEADLINE_MS,
): Promise<SpeechResult> {
  const input = buildSynthesizeInput(text, lang)
  const ctl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort()
      reject(new Error('speak deadline exceeded'))
    }, deadlineMs)
  })
  deadline.catch(() => {})
  try {
    const audioP = fetchAudio(polly, input, ctl.signal)
    const marksP = Promise.race([
      fetchMarks(polly, text, lang, ctl.signal),
      deadline.catch(() => null),
    ])
    const bytes = await Promise.race([audioP, deadline])
    const marks = await marksP
    return {
      audioBase64: Buffer.from(bytes).toString('base64'),
      voiceId: input.VoiceId,
      marks,
      durationMs: mp3DurationMs(bytes) ?? Math.round(bytes.length / FALLBACK_BYTES_PER_MS),
    }
  } catch (err) {
    logProviderError('speak', err)
    throw new ApiError('speech_failed', 502, 'Could not generate the audio. Try again.')
  } finally {
    clearTimeout(timer)
  }
}

/** A second call for the same text, voice and engine. Failing here only costs the word timings. */
async function fetchMarks(
  polly: PollyLike,
  text: string,
  lang: LangCode,
  signal: AbortSignal,
): Promise<SpeechMark[] | null> {
  try {
    const res = await polly.send(new SynthesizeSpeechCommand(buildMarksInput(text, lang)), {
      abortSignal: signal,
    })
    if (!res.AudioStream) return null
    const raw = new TextDecoder().decode(await res.AudioStream.transformToByteArray())
    const marks = parseSpeechMarks(raw)
    return marks.length > 0 ? marks : null
  } catch (err) {
    logProviderError('speak-marks', err)
    return null
  }
}
