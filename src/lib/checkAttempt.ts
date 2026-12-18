import { MAX_RECORD_SECONDS } from '../../shared/languages.ts'
import { decodeTranscribeMessage, encodeAudioEvent, TranscriptAccumulator } from './eventstream.ts'
import { PcmChunker, TARGET_SAMPLE_RATE, floatTo16BitPcm } from './pcm.ts'
import { RecorderError, openSocket } from './recorder.ts'
import { isTranscribeUrl } from './transcribeUrl.ts'

/** Audio is sent a little faster than real time; the whole attempt is under 15 seconds. */
export const SEND_INTERVAL_MS = 25
const END_WAIT_MS = 8000

type OfflineCtor = new (channels: number, length: number, rate: number) => OfflineAudioContext

/** Decodes the recorded attempt (mp4 or webm) to mono 16 kHz samples. */
export async function decodeAttempt(blob: Blob): Promise<Float32Array> {
  const Ctor: OfflineCtor | undefined =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext
  if (!Ctor) throw new RecorderError('unsupported', 'This browser cannot decode the recording.')
  // decodeAudioData resamples to the context's rate, so no separate downsampling is needed.
  const ctx = new Ctor(1, 1, TARGET_SAMPLE_RATE)
  const buffer = await ctx.decodeAudioData(await blob.arrayBuffer())
  const mono = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] = (mono[i] ?? 0) + (data[i] ?? 0)
  }
  if (buffer.numberOfChannels > 1)
    for (let i = 0; i < mono.length; i++) mono[i]! /= buffer.numberOfChannels
  return mono.subarray(0, MAX_RECORD_SECONDS * TARGET_SAMPLE_RATE)
}

/**
 * Sends 16 kHz PCM over an open Transcribe socket, then the empty end-of-stream event, and
 * resolves with the final transcript when the service closes the connection.
 */
export function streamPcm(
  socket: WebSocket,
  samples: Float32Array,
  opts: { intervalMs?: number; endWaitMs?: number } = {},
): Promise<string> {
  const { intervalMs = SEND_INTERVAL_MS, endWaitMs = END_WAIT_MS } = opts
  return new Promise<string>((resolve, reject) => {
    const accumulator = new TranscriptAccumulator()
    let settled = false
    // The timers start after the handlers that may clear them, so they live in one object.
    const timers: {
      sender?: ReturnType<typeof setInterval>
      end?: ReturnType<typeof setTimeout>
    } = {}
    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      clearInterval(timers.sender)
      clearTimeout(timers.end)
      try {
        socket.close()
      } catch {
        // already closed
      }
      fn()
    }
    const fail = (message: string, code: 'socket_failed' | 'transcribe_error' = 'socket_failed') =>
      settle(() => reject(new RecorderError(code, message)))

    socket.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      try {
        const message = decodeTranscribeMessage(new Uint8Array(e.data))
        if (message.kind === 'exception') {
          fail('No sound came through, so we stopped listening.', 'transcribe_error')
          return
        }
        for (const r of message.results) accumulator.push(r)
      } catch {
        // a frame we cannot decode is skipped
      }
    }
    socket.onerror = () => fail('The connection to the transcription service failed.')
    socket.onclose = () => settle(() => resolve(accumulator.text))

    const chunker = new PcmChunker()
    const chunks = [...chunker.push(floatTo16BitPcm(samples))]
    const rest = chunker.flush()
    if (rest) chunks.push(rest)
    let next = 0
    timers.sender = setInterval(() => {
      if (settled) return
      if (next < chunks.length) {
        socket.send(new Uint8Array(encodeAudioEvent(chunks[next++] as Uint8Array)))
        return
      }
      clearInterval(timers.sender)
      socket.send(new Uint8Array(encodeAudioEvent(new Uint8Array(0))))
      timers.end = setTimeout(() => settle(() => resolve(accumulator.text)), endWaitMs)
    }, intervalMs)
  })
}

/** Transcribes a recorded attempt in the language the presigned URL was made for. */
export async function transcribeAttempt(
  blob: Blob,
  fetchUrl: () => Promise<string>,
): Promise<string> {
  const [samples, url] = await Promise.all([decodeAttempt(blob), fetchUrl()])
  if (!isTranscribeUrl(url)) {
    throw new RecorderError(
      'url_failed',
      'The server returned an unexpected transcription address.',
    )
  }
  return streamPcm(await openSocket(url), samples)
}
