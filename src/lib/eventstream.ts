import { EventStreamCodec } from '@smithy/eventstream-codec'
import { fromUtf8, toUtf8 } from '@smithy/util-utf8'

const codec = new EventStreamCodec(toUtf8, fromUtf8)

/** One event-stream frame with string headers, as Transcribe sends and expects them. */
export function encodeFrame(
  messageType: string,
  headers: Record<string, string>,
  body: Uint8Array,
): Uint8Array {
  return codec.encode({
    headers: Object.fromEntries(
      Object.entries({ ':message-type': messageType, ...headers }).map(([name, value]) => [
        name,
        { type: 'string' as const, value },
      ]),
    ),
    body,
  })
}

/** Wraps PCM bytes in an AudioEvent frame; an empty body marks end of stream. */
export function encodeAudioEvent(pcm: Uint8Array): Uint8Array {
  return encodeFrame(
    'event',
    { ':event-type': 'AudioEvent', ':content-type': 'application/octet-stream' },
    pcm,
  )
}

export type TranscribeMessage =
  | { kind: 'transcript'; results: TranscribeResult[] }
  | { kind: 'exception'; type: string; message: string }

export interface TranscribeResult {
  resultId?: string | undefined
  isPartial: boolean
  text: string
}

export function decodeTranscribeMessage(frame: Uint8Array): TranscribeMessage {
  const message = codec.decode(frame)
  const headerValue = (name: string) => {
    const h = message.headers[name]
    return h && 'value' in h ? String(h.value) : ''
  }
  const bodyText = toUtf8(message.body)
  const messageType = headerValue(':message-type')

  if (messageType === 'exception') {
    let detail = bodyText
    try {
      const parsed = JSON.parse(bodyText) as { Message?: string; message?: string }
      detail = parsed.Message ?? parsed.message ?? bodyText
    } catch {
      // keep the raw body
    }
    return {
      kind: 'exception',
      type: headerValue(':exception-type') || 'Exception',
      message: detail,
    }
  }

  const parsed = JSON.parse(bodyText || '{}') as {
    Transcript?: {
      Results?: Array<{
        ResultId?: string
        IsPartial?: boolean
        Alternatives?: Array<{ Transcript?: string }>
      }>
    }
  }
  const results = (parsed.Transcript?.Results ?? []).map((r) => ({
    resultId: r.ResultId,
    isPartial: r.IsPartial !== false,
    text: r.Alternatives?.[0]?.Transcript ?? '',
  }))
  return { kind: 'transcript', results }
}

/** Builds the running transcript from Transcribe's partial and final results. */
export class TranscriptAccumulator {
  private finals: string[] = []
  private partial = ''

  push(result: TranscribeResult): void {
    if (result.isPartial) {
      this.partial = result.text
    } else {
      if (result.text) this.finals.push(result.text)
      this.partial = ''
    }
  }

  get text(): string {
    return [...this.finals, this.partial].filter(Boolean).join(' ').trim()
  }
}
