import { SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildSynthesizeInput, speak, type PollyLike } from '../server/services/speak.ts'

afterEach(() => vi.restoreAllMocks())

function pollyReturning(bytes: Uint8Array | Error) {
  const send = vi.fn(async (_cmd: SynthesizeSpeechCommand) => {
    if (bytes instanceof Error) throw bytes
    return { AudioStream: { transformToByteArray: async () => bytes } }
  })
  return { polly: { send } as PollyLike, send }
}

describe('buildSynthesizeInput', () => {
  it('requests a neural mp3 in the Japanese voice', () => {
    expect(buildSynthesizeInput('こんにちは', 'ja')).toEqual({
      Engine: 'neural',
      OutputFormat: 'mp3',
      TextType: 'text',
      VoiceId: 'Kazuha',
      LanguageCode: 'ja-JP',
      Text: 'こんにちは',
    })
  })

  it('uses the same code path for Spanish with a neural voice', () => {
    const input = buildSynthesizeInput('Hola', 'es')
    expect(input).toMatchObject({ Engine: 'neural', OutputFormat: 'mp3', LanguageCode: 'es-US' })
    expect(input.VoiceId).toBe('Lupe')
  })
})

describe('speak', () => {
  it('sends the command and returns base64 audio with the voice', async () => {
    const { polly, send } = pollyReturning(Uint8Array.from([0xff, 0xfb, 0x90]))
    const result = await speak(polly, 'こんにちは', 'ja')
    expect(result).toEqual({
      audioBase64: Buffer.from([0xff, 0xfb, 0x90]).toString('base64'),
      voiceId: 'Kazuha',
    })
    const command = send.mock.calls[0]?.[0]
    expect(command).toBeInstanceOf(SynthesizeSpeechCommand)
    expect(command?.input).toMatchObject({
      Engine: 'neural',
      OutputFormat: 'mp3',
      VoiceId: 'Kazuha',
    })
  })

  it('logs the failure and raises a speech_failed error', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { polly } = pollyReturning(
      Object.assign(new Error('boom'), {
        name: 'ThrottlingException',
        $metadata: { httpStatusCode: 429 },
      }),
    )
    await expect(speak(polly, 'x', 'ja')).rejects.toMatchObject({
      code: 'speech_failed',
      status: 502,
    })
    const logged = spy.mock.calls.map((c) => c.join(' ')).join('\n')
    expect(logged).toContain('"status":429')
    expect(logged).toContain('ThrottlingException')
  })
})
