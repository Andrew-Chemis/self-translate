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

export async function speak(polly: PollyLike, text: string, lang: LangCode): Promise<SpeechResult> {
  const input = buildSynthesizeInput(text, lang)
  try {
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
