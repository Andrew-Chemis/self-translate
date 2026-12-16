import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { ApiError, logProviderError } from '../errors.ts'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'

export interface SpeechResult {
  /** Base64-encoded MP3. */
  audioBase64: string
  voiceId: string
}

export interface PollyLike {
  send(command: SynthesizeSpeechCommand): Promise<{
    AudioStream?: { transformToByteArray(): Promise<Uint8Array> }
  }>
}

export function createPolly(region: string): PollyLike {
  return new PollyClient({ region }) as unknown as PollyLike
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
    const res = await polly.send(new SynthesizeSpeechCommand(input))
    if (!res.AudioStream) throw new Error('Polly returned no AudioStream')
    const bytes = await res.AudioStream.transformToByteArray()
    return { audioBase64: Buffer.from(bytes).toString('base64'), voiceId: input.VoiceId }
  } catch (err) {
    logProviderError('speak', err)
    throw new ApiError(
      'speech_failed',
      502,
      'Could not generate the audio. The text is still shown; try again.',
    )
  }
}
