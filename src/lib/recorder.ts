import { decodeTranscribeMessage, encodeAudioEvent, TranscriptAccumulator } from './eventstream.ts'
import { PcmChunker, PcmDownsampler, floatTo16BitPcm, TARGET_SAMPLE_RATE } from './pcm.ts'
import { audioContextCtor } from './audioContext.ts'
import { FrameQueue } from './frameQueue.ts'
import { isTranscribeUrl } from './transcribeUrl.ts'

type RecorderErrorCode =
  | 'unsupported'
  | 'mic_denied'
  | 'mic_missing'
  | 'mic_unavailable'
  | 'url_failed'
  | 'socket_failed'
  | 'transcribe_error'

export class RecorderError extends Error {
  readonly code: RecorderErrorCode

  constructor(code: RecorderErrorCode, message: string) {
    super(message)
    this.name = 'RecorderError'
    this.code = code
  }
}

interface RecorderOptions {
  fetchUrl(): Promise<string>
  onPartial(text: string): void
  maxSeconds: number
  /** Called when the cap ends the recording, before `done` resolves. */
  onAutoStop?(): void
}

const WORKLET_URL = '/pcm-worklet.js'
const SOCKET_OPEN_TIMEOUT_MS = 8000
const FINAL_WAIT_MS = 3000

/** Maps a getUserMedia failure to a RecorderError with text fit to show. */
export function micError(err: unknown): RecorderError {
  const name = (err as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new RecorderError(
      'mic_denied',
      'Microphone access was denied. Allow it in your browser settings and try again.',
    )
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new RecorderError('mic_missing', 'No microphone was found on this device.')
  }
  return new RecorderError(
    'mic_unavailable',
    'The microphone could not be started. Is another app using it?',
  )
}

export class TranscribeRecorder {
  readonly done: Promise<string>
  private resolveDone!: (text: string) => void
  private rejectDone!: (err: Error) => void
  private stopped = false
  private readonly accumulator = new TranscriptAccumulator()
  private readonly downsampler: PcmDownsampler
  private readonly chunker = new PcmChunker()
  private cleanupAudio: () => void = () => {}
  private timer: ReturnType<typeof setTimeout> | undefined

  /** Frames captured before the socket opened, then the live stream. */
  private readonly frames = new FrameQueue<Uint8Array>()
  private readonly urlReady: Promise<string>
  private socket: WebSocket | null = null
  private readonly opts: RecorderOptions

  private constructor(urlReady: Promise<string>, opts: RecorderOptions, sampleRate: number) {
    this.urlReady = urlReady
    this.opts = opts
    this.downsampler = new PcmDownsampler(sampleRate, TARGET_SAMPLE_RATE)
    this.done = new Promise<string>((resolve, reject) => {
      this.resolveDone = resolve
      this.rejectDone = reject
    })
    this.done.catch(() => {})
  }

  /**
   * Must be called directly from a user gesture: the AudioContext is created and
   * resumed before the first await, which iOS Safari requires.
   *
   * The microphone, the presigned address and the capture worklet start together. The
   * socket opens only once the microphone is granted, so a refused or dismissed prompt never
   * starts a transcription session. The promise resolves as soon as capture runs; audio taken
   * while the socket connects is held and sent first. A socket that never opens ends `done`
   * with an error.
   */
  static async start(opts: RecorderOptions): Promise<TranscribeRecorder> {
    const AudioCtx = audioContextCtor()
    if (!AudioCtx || !navigator.mediaDevices?.getUserMedia || typeof WebSocket === 'undefined') {
      throw new RecorderError(
        'unsupported',
        'This browser cannot record audio here. Use a recent Safari or Chrome over https.',
      )
    }

    const ctx = new AudioCtx()
    const resumed = ctx.resume().catch(() => {})
    const streamPromise = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    })
    streamPromise.catch(() => {})
    const workletPromise = loadWorklet(ctx)
    const urlPromise = resolveUrl(opts.fetchUrl)
    urlPromise.catch(() => {})
    let stream: MediaStream | undefined

    try {
      try {
        stream = await streamPromise
      } catch (err) {
        throw micError(err)
      }
      await resumed
      const useWorklet = await workletPromise
      const recorder = new TranscribeRecorder(urlPromise, opts, ctx.sampleRate)
      recorder.attach(ctx, stream, useWorklet)
      return recorder
    } catch (err) {
      stream?.getTracks().forEach((t) => t.stop())
      void ctx.close().catch(() => {})
      throw err
    }
  }

  private attach(ctx: AudioContext, stream: MediaStream, useWorklet: boolean): void {
    const source = ctx.createMediaStreamSource(stream)
    const onSamples = (samples: Float32Array) => this.handleSamples(samples)
    let node: AudioNode
    let teardownNode: () => void

    if (useWorklet) {
      const worklet = new AudioWorkletNode(ctx, 'pcm-capture')
      worklet.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data)
      node = worklet
      teardownNode = () => {
        worklet.port.onmessage = null
      }
    } else {
      const processor = ctx.createScriptProcessor(4096, 1, 1)
      processor.onaudioprocess = (e) => onSamples(new Float32Array(e.inputBuffer.getChannelData(0)))
      node = processor
      teardownNode = () => {
        processor.onaudioprocess = null
      }
    }

    source.connect(node)
    // A worklet or script node only runs while connected to the destination; it outputs silence.
    node.connect(ctx.destination)

    this.cleanupAudio = () => {
      teardownNode()
      try {
        source.disconnect()
        node.disconnect()
      } catch {
        // already disconnected
      }
      stream.getTracks().forEach((t) => t.stop())
      void ctx.close().catch(() => {})
    }

    this.urlReady.then(openTranscribeSocket).then(
      (socket) => this.onSocketOpen(socket),
      (err: unknown) =>
        this.fail(
          err instanceof Error
            ? err
            : new RecorderError('socket_failed', 'Could not connect to the transcription service.'),
        ),
    )

    this.timer = setTimeout(() => {
      this.opts.onAutoStop?.()
      void this.stop()
    }, this.opts.maxSeconds * 1000)
  }

  private onSocketOpen(socket: WebSocket): void {
    if (this.finished) {
      socket.close()
      return
    }
    if (socket.readyState !== WebSocket.OPEN) {
      this.fail(
        new RecorderError('socket_failed', 'The connection to the transcription service closed.'),
      )
      return
    }
    this.socket = socket
    // The wait for the socket is over; endStream sets its own time for the held audio.
    clearTimeout(this.deadline)
    socket.onmessage = (e: MessageEvent<ArrayBuffer>) => this.handleFrame(e.data)
    socket.onerror = () =>
      this.fail(
        new RecorderError('socket_failed', 'The connection to the transcription service failed.'),
      )
    socket.onclose = (e) => {
      if (!this.stopped) {
        this.fail(
          new RecorderError(
            'socket_failed',
            `The transcription connection closed unexpectedly (code ${e.code}).`,
          ),
        )
      } else {
        this.finish()
      }
    }
    this.frames.open((frame) => this.transmit(frame))
    if (this.stopped) this.endStream()
  }

  private handleSamples(samples: Float32Array): void {
    if (this.stopped) return
    const pcm = floatTo16BitPcm(this.downsampler.process(samples))
    for (const chunk of this.chunker.push(pcm)) this.frames.push(chunk)
  }

  private transmit(pcm: Uint8Array): void {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(new Uint8Array(encodeAudioEvent(pcm)))
  }

  private handleFrame(data: ArrayBuffer): void {
    try {
      const message = decodeTranscribeMessage(new Uint8Array(data))
      if (message.kind === 'exception') {
        // The provider's own text is never shown; "no audio for 15 seconds" is the usual cause.
        this.fail(
          new RecorderError(
            'transcribe_error',
            'No sound came through, so we stopped listening. Tap Speak to try again.',
          ),
        )
        return
      }
      for (const r of message.results) this.accumulator.push(r)
      this.opts.onPartial(this.accumulator.text)
    } catch {
      // a frame we cannot decode is skipped; the final transcript is built from the rest
    }
  }

  private fail(err: Error): void {
    if (this.finished) return
    this.stopStreaming()
    this.finished = true
    clearTimeout(this.deadline)
    this.rejectDone(err)
  }

  private finished = false
  private deadline: ReturnType<typeof setTimeout> | undefined

  private finish(): void {
    if (this.finished) return
    this.finished = true
    clearTimeout(this.deadline)
    this.frames.close()
    this.cleanupAudio()
    this.resolveDone(this.accumulator.text)
  }

  private stopStreaming(): void {
    this.stopped = true
    this.frames.close()
    if (this.timer) clearTimeout(this.timer)
    this.cleanupAudio()
    try {
      this.socket?.close()
    } catch {
      // already closed
    }
  }

  /** Ends the recording and resolves with the final transcript. Safe to call twice. */
  stop(): Promise<string> {
    if (this.stopped) return this.done
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.cleanupAudio()
    // With the socket still connecting, the held audio goes out when it opens.
    if (this.socket) this.endStream()
    else {
      this.deadline = setTimeout(
        () =>
          this.fail(
            new RecorderError('socket_failed', 'Could not connect to the transcription service.'),
          ),
        SOCKET_OPEN_TIMEOUT_MS,
      )
    }
    return this.done
  }

  /** Sends what is left of the audio and the empty frame that asks for the final result. */
  private endStream(): void {
    try {
      const rest = this.chunker.flush()
      if (rest) this.frames.push(rest)
      this.frames.push(new Uint8Array(0))
    } catch {
      // fall through to the timeout below
    }
    setTimeout(() => {
      try {
        this.socket?.close()
      } catch {
        // already closed
      }
      this.finish()
    }, FINAL_WAIT_MS + this.frames.drainMs)
  }
}

/** True when the capture worklet loaded; false sends capture through the script processor. */
async function loadWorklet(ctx: AudioContext): Promise<boolean> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return false
  try {
    await ctx.audioWorklet.addModule(WORKLET_URL)
    return true
  } catch {
    return false
  }
}

async function resolveUrl(fetchUrl: () => Promise<string>): Promise<string> {
  try {
    return await fetchUrl()
  } catch (err) {
    if (err instanceof RecorderError) throw err
    throw new RecorderError(
      'url_failed',
      (err as Error).message || 'Could not start transcription.',
    )
  }
}

let workletWarmed = false

/**
 * Fetches the capture worklet so the first tap on Speak finds it in the cache. It makes no
 * AudioContext and opens no microphone, so it is safe before any gesture.
 */
export function warmRecorder(): void {
  if (workletWarmed || typeof fetch === 'undefined') return
  workletWarmed = true
  fetch(WORKLET_URL).catch(() => {
    workletWarmed = false
  })
}

/** Opens the Transcribe socket, after checking the server sent an address that belongs to it. */
export async function openTranscribeSocket(url: string): Promise<WebSocket> {
  if (!isTranscribeUrl(url)) {
    throw new RecorderError(
      'url_failed',
      'The server returned an unexpected transcription address.',
    )
  }
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    socket.binaryType = 'arraybuffer'
    const timeout = setTimeout(() => {
      socket.close()
      reject(
        new RecorderError('socket_failed', 'Timed out connecting to the transcription service.'),
      )
    }, SOCKET_OPEN_TIMEOUT_MS)
    socket.onopen = () => {
      clearTimeout(timeout)
      resolve(socket)
    }
    socket.onerror = () => {
      clearTimeout(timeout)
      reject(new RecorderError('socket_failed', 'Could not connect to the transcription service.'))
    }
  })
}
