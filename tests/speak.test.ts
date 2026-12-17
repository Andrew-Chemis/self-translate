import { SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildMarksInput,
  buildSynthesizeInput,
  pollyClientConfig,
  speak,
  type PollyLike,
} from '../server/services/speak.ts'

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

describe('buildMarksInput', () => {
  it('asks for json word marks with the same text, voice, engine and language', () => {
    const marks = buildMarksInput('こんにちは', 'ja')
    expect(marks).toEqual({
      ...buildSynthesizeInput('こんにちは', 'ja'),
      OutputFormat: 'json',
      SpeechMarkTypes: ['word'],
    })
  })
})

function framed(frames: number): Uint8Array {
  // MPEG-2 Layer III, 24 kHz, 48 kbps: 144-byte frames of 576 samples.
  const out = new Uint8Array(frames * 144)
  for (let i = 0; i < frames; i++) out.set([0xff, 0xf3, 0x64, 0xc0], i * 144)
  return out
}

describe('speak', () => {
  const markLines = ['{"time":0,"type":"word","start":0,"end":15,"value":"こんにちは"}', ''].join(
    '\n',
  )

  function pollyWith(audio: Uint8Array, marks: string | Error) {
    const send = vi.fn(async (cmd: SynthesizeSpeechCommand) => {
      if (cmd.input.OutputFormat === 'json') {
        if (marks instanceof Error) throw marks
        return {
          AudioStream: { transformToByteArray: async () => new TextEncoder().encode(marks) },
        }
      }
      return { AudioStream: { transformToByteArray: async () => audio } }
    })
    return { polly: { send } as PollyLike, send }
  }

  it('returns base64 audio, its duration and the word marks from a second call', async () => {
    const audio = framed(100)
    const { polly, send } = pollyWith(audio, markLines)
    const result = await speak(polly, 'こんにちは', 'ja')
    expect(result).toEqual({
      audioBase64: Buffer.from(audio).toString('base64'),
      voiceId: 'Kazuha',
      marks: [{ time: 0, start: 0, end: 15, value: 'こんにちは' }],
      durationMs: 2400,
    })
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(SynthesizeSpeechCommand)
    expect(send.mock.calls[0]?.[0].input).toMatchObject({ OutputFormat: 'mp3', VoiceId: 'Kazuha' })
    expect(send.mock.calls[1]?.[0].input).toMatchObject({
      OutputFormat: 'json',
      SpeechMarkTypes: ['word'],
      Text: 'こんにちは',
      Engine: 'neural',
    })
  })

  it('still returns the audio, with null marks, when the marks call fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { polly } = pollyWith(framed(10), new Error('boom'))
    const result = await speak(polly, 'x', 'ja')
    expect(result.marks).toBeNull()
    expect(result.audioBase64).not.toBe('')
    expect(spy).toHaveBeenCalled()
  })

  it('estimates the duration from the byte count when the MP3 header is unreadable', async () => {
    const { polly } = pollyWith(new Uint8Array(6000), markLines)
    expect((await speak(polly, 'x', 'ja')).durationMs).toBe(1000)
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

describe('pollyClientConfig', () => {
  it('fails a slow call in 10 s, well inside the function limit', () => {
    const c = pollyClientConfig('us-west-2')
    expect(c.requestHandler.requestTimeout).toBe(10_000)
    expect(c.maxAttempts).toBe(2)
  })
})
