// Frame and clip builders shared by the unit suite and the screenshot suite's mock layer.
import { fromUtf8 } from '@smithy/util-utf8'
import { encodeFrame } from '../../src/lib/eventstream.ts'

/** A server frame whose body is JSON, as Transcribe sends events and exceptions. */
export function jsonFrame(messageType: string, headers: Record<string, string>, body: unknown) {
  return encodeFrame(
    messageType,
    { ...headers, ':content-type': 'application/json' },
    fromUtf8(JSON.stringify(body)),
  )
}

export function transcriptFrame(isPartial: boolean, text: string, resultId = 'r') {
  return jsonFrame(
    'event',
    { ':event-type': 'TranscriptEvent' },
    {
      Transcript: {
        Results: [
          { ResultId: resultId, IsPartial: isPartial, Alternatives: [{ Transcript: text }] },
        ],
      },
    },
  )
}

export function exceptionFrame(message: string) {
  return jsonFrame('exception', { ':exception-type': 'BadRequestException' }, { Message: message })
}

/** `count` frames of `size` bytes that each start with `header`, the rest zeros. */
export function mpegFrames(count: number, header: number[], size: number): Uint8Array {
  const out = new Uint8Array(count * size)
  for (let i = 0; i < count; i++) out.set(header, i * size)
  return out
}

/** A silent MP3 made in code: MPEG-1 Layer III, 128 kbps, 44.1 kHz frames of zeros (26 ms each). */
export function silentMp3(ms: number): Buffer {
  return Buffer.from(mpegFrames(Math.ceil(ms / 26.1), [0xff, 0xfb, 0x90, 0x00], 417))
}
