import { NodeHttpHandler } from '@smithy/node-http-handler'
import { SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { mpegFrames } from './fixtures/frames.ts'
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

describe('Italian speech', () => {
  it('uses a neural it-IT voice and asks for the same word marks', () => {
    const input = buildSynthesizeInput('Buongiorno', 'it')
    expect(input).toMatchObject({ Engine: 'neural', OutputFormat: 'mp3', LanguageCode: 'it-IT' })
    expect(input.VoiceId).toBe('Bianca')
    expect(buildMarksInput('Buongiorno', 'it')).toMatchObject({
      OutputFormat: 'json',
      SpeechMarkTypes: ['word'],
      VoiceId: 'Bianca',
    })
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

// MPEG-2 Layer III, 24 kHz, 48 kbps: 144-byte frames of 576 samples.
const framed = (frames: number) => mpegFrames(frames, [0xff, 0xf3, 0x64, 0xc0], 144)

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
  it('uses HTTP/1.1 and leaves retries to the SDK', () => {
    const c = pollyClientConfig('us-west-2')
    expect(c.requestHandler).toBeInstanceOf(NodeHttpHandler)
    expect(c.maxAttempts).toBe(3)
  })
})

describe('speak calls', () => {
  const audio = new Uint8Array(6000)
  const ok = { AudioStream: { transformToByteArray: async () => audio } }

  it('never re-runs the audio call when the marks call fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const send = vi.fn(async (cmd: SynthesizeSpeechCommand) => {
      if (cmd.input.OutputFormat === 'json') {
        throw Object.assign(new Error('x'), { code: 'ECONNRESET' })
      }
      return ok
    })
    const result = await speak({ send } as PollyLike, 'x', 'ja')
    expect(result.marks).toBeNull()
    expect(send.mock.calls.filter((c) => c[0].input.OutputFormat === 'mp3')).toHaveLength(1)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('does not retry at app level when the audio call fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const send = vi.fn(async (cmd: SynthesizeSpeechCommand) => {
      if (cmd.input.OutputFormat === 'mp3') {
        throw Object.assign(new Error('x'), { code: 'ECONNRESET' })
      }
      return ok
    })
    await expect(speak({ send } as PollyLike, 'x', 'ja')).rejects.toMatchObject({
      code: 'speech_failed',
    })
    expect(send.mock.calls.filter((c) => c[0].input.OutputFormat === 'mp3')).toHaveLength(1)
  })

  it('gives up at the deadline and aborts both calls', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const signals: (AbortSignal | undefined)[] = []
    const send = vi.fn(
      (_cmd: SynthesizeSpeechCommand, o?: { abortSignal?: AbortSignal }) =>
        new Promise<never>(() => {
          signals.push(o?.abortSignal)
        }),
    )
    const pending = speak({ send } as unknown as PollyLike, 'x', 'ja')
    const assertion = expect(pending).rejects.toMatchObject({ code: 'speech_failed' })
    await vi.advanceTimersByTimeAsync(25_001)
    await assertion
    expect(signals).toHaveLength(2)
    expect(signals.every((s) => s?.aborted)).toBe(true)
    vi.useRealTimers()
  })

  it('returns the audio with null marks when only the marks call hangs past the deadline', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const send = vi.fn((cmd: SynthesizeSpeechCommand) =>
      cmd.input.OutputFormat === 'json' ? new Promise<never>(() => {}) : Promise.resolve(ok),
    )
    const pending = speak({ send } as unknown as PollyLike, 'x', 'ja')
    await vi.advanceTimersByTimeAsync(25_001)
    const result = await pending
    expect(result.marks).toBeNull()
    expect(result.audioBase64).not.toBe('')
    vi.useRealTimers()
  })
})
