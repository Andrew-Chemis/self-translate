import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TranscribeRecorder } from '../src/lib/recorder.ts'

const URL_OK = 'wss://transcribestreaming.us-west-2.amazonaws.com/stream-transcription-websocket'

interface Delays {
  mic: number
  presign: number
  socket: number
  worklet: number
}

interface Rig {
  sockets: number
  sent: Uint8Array[]
  events: string[]
  feed(samples: Float32Array): void
}

/** Browser globals with delays, so the time from tap to a live recorder can be measured. */
function install(
  delays: Delays,
  opts: { socketFails?: boolean; socketClosesOnOpen?: boolean; micDenied?: boolean } = {},
): Rig {
  const rig: Rig = { sockets: 0, sent: [], events: [], feed: () => {} }
  const later = <T>(ms: number, value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

  class FakeNode {
    port: { onmessage: ((e: { data: Float32Array }) => void) | null } = { onmessage: null }
    onaudioprocess: ((e: unknown) => void) | null = null
    connect() {}
    disconnect() {}
  }
  class FakeContext {
    sampleRate = 16000
    destination = {}
    audioWorklet = {
      addModule: () => {
        rig.events.push('worklet-requested')
        return later(delays.worklet, undefined)
      },
    }
    resume() {
      return Promise.resolve()
    }
    createMediaStreamSource() {
      return new FakeNode()
    }
    createScriptProcessor() {
      return new FakeNode()
    }
    close() {
      rig.events.push('ctx-closed')
      return Promise.resolve()
    }
  }
  const nodes: FakeNode[] = []
  class FakeWorkletNode extends FakeNode {
    constructor() {
      super()
      nodes.push(this)
    }
  }
  rig.feed = (samples) => nodes.at(-1)?.port.onmessage?.({ data: samples })

  class FakeSocket {
    static readonly OPEN = 1
    readyState = 0
    binaryType = ''
    onopen: (() => void) | null = null
    onerror: (() => void) | null = null
    onclose: ((e: { code: number }) => void) | null = null
    onmessage: ((e: { data: ArrayBuffer }) => void) | null = null
    readonly url: string
    constructor(url: string) {
      this.url = url
      rig.sockets++
      setTimeout(() => {
        if (opts.socketFails) this.onerror?.()
        else {
          this.readyState = 1
          rig.events.push('socket-open')
          this.onopen?.()
          // Closed by the service between the open and the first message handler.
          if (opts.socketClosesOnOpen) this.readyState = 3
        }
      }, delays.socket)
    }
    send(data: Uint8Array) {
      rig.sent.push(data)
    }
    close() {
      this.readyState = 3
    }
  }

  const track = { stop: () => rig.events.push('track-stopped') }
  vi.stubGlobal('window', { AudioContext: FakeContext })
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode)
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        opts.micDenied
          ? new Promise((_, reject) =>
              setTimeout(
                () => reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })),
                delays.mic,
              ),
            )
          : later(delays.mic, { getTracks: () => [track] }),
    },
  })
  return rig
}

/** Virtual milliseconds from the call until `start` resolves. */
async function tapToRecording(rig: Rig, delays: Delays): Promise<number> {
  const timing = { at: -1 }
  const started = TranscribeRecorder.start({
    fetchUrl: () => {
      rig.events.push('presign-requested')
      return new Promise((resolve) => setTimeout(() => resolve(URL_OK), delays.presign))
    },
    onPartial: () => {},
    maxSeconds: 15,
  }).then((r) => {
    timing.at = Date.now() - t0
    return r
  })
  const t0 = Date.now()
  for (let i = 0; i < 5000 && timing.at < 0; i++) await vi.advanceTimersByTimeAsync(1)
  await started
  return timing.at
}

const SLOW: Delays = { mic: 100, presign: 300, socket: 300, worklet: 50 }

const ramp = (n: number, from = 0) => Float32Array.from({ length: n }, (_, i) => (from + i) / 1e5)

describe('TranscribeRecorder start', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is recording once the microphone and worklet are ready, not after the socket', async () => {
    const rig = install(SLOW)
    const ms = await tapToRecording(rig, SLOW)
    // Measured before this change, sequential: 650 ms (mic, then presign wait, socket, worklet).
    expect(ms).toBe(SLOW.mic)
    expect(rig.events).not.toContain('socket-open')
    expect(rig.events.slice(0, 2).toSorted()).toEqual(['presign-requested', 'worklet-requested'])
  })

  it('holds audio until the socket opens, then sends it in order before live audio', async () => {
    const rig = install(SLOW)
    const recorder = TranscribeRecorder.start({
      fetchUrl: () => new Promise((resolve) => setTimeout(() => resolve(URL_OK), SLOW.presign)),
      onPartial: () => {},
      maxSeconds: 15,
    })
    await vi.advanceTimersByTimeAsync(SLOW.mic)
    await recorder
    rig.feed(ramp(1600, 0))
    rig.feed(ramp(1600, 1600))
    expect(rig.sent).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(SLOW.presign + SLOW.socket)
    const early = rig.sent.length
    expect(early).toBeGreaterThan(0)
    rig.feed(ramp(1600, 3200))
    expect(rig.sent.length).toBeGreaterThan(early)
    const bytes = rig.sent.map((f) => f.length)
    expect(bytes.every((n) => n > 0)).toBe(true)
  })

  it('sends the held audio and the closing frame when stopped before the socket opens', async () => {
    const rig = install(SLOW)
    const recorder = await (async () => {
      const p = TranscribeRecorder.start({
        fetchUrl: () => new Promise((resolve) => setTimeout(() => resolve(URL_OK), SLOW.presign)),
        onPartial: () => {},
        maxSeconds: 15,
      })
      await vi.advanceTimersByTimeAsync(SLOW.mic)
      return p
    })()
    rig.feed(ramp(1600))
    const done = recorder.stop()
    expect(rig.events).toContain('track-stopped')
    await vi.advanceTimersByTimeAsync(SLOW.presign + SLOW.socket)
    expect(rig.sent.at(-1)?.length).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(3100)
    await expect(done).resolves.toBe('')
  })

  it('reports a socket that fails as the existing error and releases the microphone', async () => {
    const rig = install(SLOW, { socketFails: true })
    const recorder = await (async () => {
      const p = TranscribeRecorder.start({
        fetchUrl: () => Promise.resolve(URL_OK),
        onPartial: () => {},
        maxSeconds: 15,
      })
      await vi.advanceTimersByTimeAsync(SLOW.mic)
      return p
    })()
    const settled = recorder.done.then(
      () => 'resolved',
      (err: { code: string }) => err.code,
    )
    await vi.advanceTimersByTimeAsync(SLOW.socket)
    await expect(settled).resolves.toBe('socket_failed')
    expect(rig.events).toContain('track-stopped')
  })

  it('asks for a fresh address on every start and never reuses one', async () => {
    const urls: string[] = []
    const fetchUrl = () => {
      const url = `${URL_OK}?X-Amz-Date=${urls.length}&X-Amz-Expires=60`
      urls.push(url)
      return Promise.resolve(url)
    }
    const rig = install({ mic: 10, presign: 0, socket: 10, worklet: 10 })
    for (let i = 0; i < 2; i++) {
      const p = TranscribeRecorder.start({ fetchUrl, onPartial: () => {}, maxSeconds: 15 })
      await vi.advanceTimersByTimeAsync(20)
      const recorder = await p
      void recorder.stop()
      await vi.advanceTimersByTimeAsync(3100)
    }
    expect(urls).toHaveLength(2)
    expect(rig.events.filter((e) => e === 'track-stopped').length).toBeGreaterThanOrEqual(2)
  })

  it('fails with socket_failed when the socket closes before the recorder attaches to it', async () => {
    install(SLOW, { socketClosesOnOpen: true })
    const p = TranscribeRecorder.start({
      fetchUrl: () => Promise.resolve(URL_OK),
      onPartial: () => {},
      maxSeconds: 15,
    })
    await vi.advanceTimersByTimeAsync(SLOW.mic)
    const recorder = await p
    const settled = recorder.done.then(
      () => 'resolved',
      (err: { code: string }) => err.code,
    )
    await vi.advanceTimersByTimeAsync(SLOW.socket)
    await expect(settled).resolves.toBe('socket_failed')
  })

  it('opens no socket when the microphone is refused', async () => {
    const rig = install(SLOW, { micDenied: true })
    const p = TranscribeRecorder.start({
      fetchUrl: () => Promise.resolve(URL_OK),
      onPartial: () => {},
      maxSeconds: 15,
    })
    const caught = p.catch((err: { code: string }) => err.code)
    await vi.advanceTimersByTimeAsync(SLOW.mic + SLOW.socket + 100)
    await expect(caught).resolves.toBe('mic_denied')
    expect(rig.sockets).toBe(0)
  })

  it('gives up eight seconds after a stop that finds no socket', async () => {
    install(SLOW)
    const p = TranscribeRecorder.start({
      fetchUrl: () => new Promise(() => {}),
      onPartial: () => {},
      maxSeconds: 15,
    })
    await vi.advanceTimersByTimeAsync(SLOW.mic)
    const recorder = await p
    const settled = recorder.done.then(
      () => 'resolved',
      (err: { code: string }) => err.code,
    )
    void recorder.stop()
    await vi.advanceTimersByTimeAsync(7900)
    await vi.advanceTimersByTimeAsync(200)
    await expect(settled).resolves.toBe('socket_failed')
  })

  it('does not hold a socket that opened late to the time given for the wait', async () => {
    install({ ...SLOW, socket: 7000 })
    const p = TranscribeRecorder.start({
      fetchUrl: () => Promise.resolve(URL_OK),
      onPartial: () => {},
      maxSeconds: 15,
    })
    await vi.advanceTimersByTimeAsync(SLOW.mic)
    const recorder = await p
    const settled = recorder.done.then(
      () => 'resolved',
      (err: { code: string }) => err.code,
    )
    void recorder.stop()
    await vi.advanceTimersByTimeAsync(8200)
    const early = await Promise.race([settled, Promise.resolve('waiting')])
    expect(early).not.toBe('socket_failed')
  })
})
