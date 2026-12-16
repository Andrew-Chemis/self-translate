import { EventStreamCodec } from '@smithy/eventstream-codec'
import { fromUtf8, toUtf8 } from '@smithy/util-utf8'
import { describe, expect, it } from 'vitest'
import {
  TranscriptAccumulator,
  decodeTranscribeMessage,
  encodeAudioEvent,
} from '../src/lib/eventstream.ts'
import { isTranscribeUrl } from '../src/lib/transcribeUrl.ts'

const codec = new EventStreamCodec(toUtf8, fromUtf8)

function serverFrame(messageType: string, headers: Record<string, string>, body: unknown) {
  return codec.encode({
    headers: {
      ':message-type': { type: 'string', value: messageType },
      ...Object.fromEntries(
        Object.entries(headers).map(([k, v]) => [k, { type: 'string' as const, value: v }]),
      ),
    },
    body: fromUtf8(JSON.stringify(body)),
  })
}

describe('encodeAudioEvent', () => {
  it('frames PCM as an AudioEvent with the required headers', () => {
    const pcm = Uint8Array.from([1, 2, 3, 4])
    const message = codec.decode(encodeAudioEvent(pcm))
    expect(message.headers[':message-type']?.value).toBe('event')
    expect(message.headers[':event-type']?.value).toBe('AudioEvent')
    expect(message.headers[':content-type']?.value).toBe('application/octet-stream')
    expect(Array.from(message.body)).toEqual([1, 2, 3, 4])
  })

  it('encodes an empty body as the end-of-stream frame', () => {
    expect(codec.decode(encodeAudioEvent(new Uint8Array(0))).body.length).toBe(0)
  })
})

describe('decodeTranscribeMessage', () => {
  it('reads partial and final results', () => {
    const frame = serverFrame(
      'event',
      { ':event-type': 'TranscriptEvent' },
      {
        Transcript: {
          Results: [
            { ResultId: 'a', IsPartial: true, Alternatives: [{ Transcript: 'hello wor' }] },
            { ResultId: 'b', IsPartial: false, Alternatives: [{ Transcript: 'hello world' }] },
          ],
        },
      },
    )
    expect(decodeTranscribeMessage(frame)).toEqual({
      kind: 'transcript',
      results: [
        { resultId: 'a', isPartial: true, text: 'hello wor' },
        { resultId: 'b', isPartial: false, text: 'hello world' },
      ],
    })
  })

  it('surfaces exception frames with their type and message', () => {
    const frame = serverFrame(
      'exception',
      { ':exception-type': 'BadRequestException' },
      {
        Message: 'Your request timed out',
      },
    )
    expect(decodeTranscribeMessage(frame)).toEqual({
      kind: 'exception',
      type: 'BadRequestException',
      message: 'Your request timed out',
    })
  })
})

describe('TranscriptAccumulator', () => {
  it('replaces the partial and appends finals', () => {
    const acc = new TranscriptAccumulator()
    acc.push({ isPartial: true, text: 'how are' })
    expect(acc.text).toBe('how are')
    acc.push({ isPartial: false, text: 'How are you?' })
    acc.push({ isPartial: true, text: 'I am' })
    expect(acc.text).toBe('How are you? I am')
    acc.push({ isPartial: false, text: "I'm fine." })
    expect(acc.text).toBe("How are you? I'm fine.")
  })
})

describe('isTranscribeUrl', () => {
  it('accepts only wss Transcribe streaming hosts', () => {
    expect(isTranscribeUrl('wss://transcribestreaming.us-west-2.amazonaws.com:8443/x?a=b')).toBe(
      true,
    )
    expect(isTranscribeUrl('wss://evil.example.com/x')).toBe(false)
    expect(isTranscribeUrl('ws://transcribestreaming.us-west-2.amazonaws.com/x')).toBe(false)
    expect(
      isTranscribeUrl('wss://transcribestreaming.us-west-2.amazonaws.com.evil.example/x'),
    ).toBe(false)
    expect(isTranscribeUrl('nonsense')).toBe(false)
  })
})
