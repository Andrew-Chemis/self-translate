import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhraseAudio, SLOW_RATE, base64ToBlobUrl } from '../src/lib/audio.ts'
import { playInMode, spanForMode, speedRate } from '../src/lib/speed.ts'

describe('audio helpers', () => {
  it('slow playback is a rate change, not a second synthesis', () => {
    expect(SLOW_RATE).toBe(0.7)
  })

  it('turns base64 into an audio/mpeg blob URL with the same bytes', async () => {
    const bytes = Uint8Array.from([0xff, 0xfb, 0x90, 0x00, 0x01])
    const url = base64ToBlobUrl(Buffer.from(bytes).toString('base64'))
    expect(url).toMatch(/^blob:/)
    const blob = await (await fetch(url)).blob()
    expect(blob.type).toBe('audio/mpeg')
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    URL.revokeObjectURL(url)
  })
})

class FakeAudio {
  static last: FakeAudio
  listeners = new Map<string, Array<() => void>>()
  src = ''
  currentTime = 0
  readyState = 4
  paused = true
  ended = false
  playbackRate = 1
  defaultPlaybackRate = 1
  preservesPitch = true
  plays: string[] = []
  pauses = 0
  constructor() {
    FakeAudio.last = this
  }
  addEventListener(name: string, fn: () => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn])
  }
  removeEventListener() {}
  emit(name: string) {
    for (const fn of this.listeners.get(name) ?? []) fn()
  }
  async play() {
    this.paused = false
    this.plays.push(this.src.startsWith('data:') ? 'silent' : 'real')
  }
  pause() {
    if (this.paused) return
    this.paused = true
    this.pauses += 1
    queueMicrotask(() => this.emit('pause'))
  }
}

describe('PhraseAudio', () => {
  beforeEach(() => {
    vi.stubGlobal('Audio', FakeAudio)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('ignores the silent unlock clip ending or pausing before the real audio plays', async () => {
    let release: (b64: string) => void = () => {}
    const audio = new PhraseAudio(() => new Promise<string>((r) => (release = r)))
    audio.unlock()
    const el = FakeAudio.last
    expect(el.plays).toEqual(['silent'])
    let settled: string | null = null
    const playing = audio.playSpan(null, 1).then((end) => (settled = end))

    el.emit('ended')
    el.emit('pause')
    await vi.advanceTimersByTimeAsync(10)
    expect(settled).toBeNull()

    release(Buffer.from([1, 2, 3]).toString('base64'))
    await vi.advanceTimersByTimeAsync(10)
    expect(el.plays).toEqual(['silent', 'real'])
    el.emit('ended')
    await playing
    expect(settled).toBe('done')
  })

  it('asks for the audio again after a failed load', async () => {
    const get = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(Buffer.from([1]).toString('base64'))
    const audio = new PhraseAudio(get)
    audio.unlock()
    await expect(audio.playSpan(null, 1)).rejects.toThrow('offline')
    const again = audio.playSpan({ startMs: 0, endMs: 100 }, 1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await again).toBe('done')
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('makes no blob URL for audio that arrives after dispose', async () => {
    const create = vi.spyOn(URL, 'createObjectURL')
    let release: (b64: string) => void = () => {}
    const audio = new PhraseAudio(() => new Promise<string>((r) => (release = r)))
    audio.unlock()
    const playing = audio.playSpan(null, 1)
    audio.dispose()
    release(Buffer.from([1]).toString('base64'))
    expect(await playing).toBe('stopped')
    expect(create).not.toHaveBeenCalled()
    create.mockRestore()
  })

  it('plays a span by seeking one reused element and stops at its end', async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    const ticks: Array<number | null> = []
    audio.setOnTick((ms) => ticks.push(ms))
    audio.unlock()
    const el = FakeAudio.last
    let ended: string | null = null
    const p = audio.playSpan({ startMs: 400, endMs: 900 }, 1).then((e) => (ended = e))
    await vi.advanceTimersByTimeAsync(5)
    expect(el.currentTime).toBeCloseTo(0.4)
    el.currentTime = 0.7
    await vi.advanceTimersByTimeAsync(20)
    expect(ended).toBeNull()
    el.currentTime = 0.91
    await vi.advanceTimersByTimeAsync(20)
    await p
    expect(ended).toBe('done')
    expect(el.paused).toBe(true)
    expect(ticks.at(-1)).toBeNull()
    expect(ticks.some((t) => t !== null && t >= 700)).toBe(true)

    // The same element serves the next span.
    const second = audio.playSpan({ startMs: 100, endMs: 200 }, 1)
    await vi.advanceTimersByTimeAsync(400)
    expect(await second).toBe('done')
    expect(FakeAudio.last).toBe(el)
    expect(el.currentTime).toBeCloseTo(0.1)
  })

  it('ends a span with a timer when no frame ticks arrive', async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    audio.unlock()
    const p = audio.playSpan({ startMs: 0, endMs: 500 }, 0.5)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await p).toBe('done')
  })

  it('resolves a replaced play as stopped, and a stop as stopped', async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    audio.unlock()
    const first = audio.playSpan(null, 1)
    await vi.advanceTimersByTimeAsync(5)
    const second = audio.playSpan({ startMs: 0, endMs: 100 }, 1)
    expect(await first).toBe('stopped')
    await vi.advanceTimersByTimeAsync(5)
    audio.stop()
    expect(await second).toBe('stopped')
  })

  it('counts the pause a browser sends as the audio runs out as done', async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    audio.unlock()
    const el = FakeAudio.last
    const p = audio.playSpan({ startMs: 0, endMs: 900 }, 1)
    await vi.advanceTimersByTimeAsync(5)
    el.paused = true
    el.ended = true
    el.emit('pause')
    el.emit('ended')
    expect(await p).toBe('done')
  })

  it('reports an outside pause as interrupted but not its own pause', async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    audio.unlock()
    const el = FakeAudio.last
    const p = audio.playSpan(null, 1)
    await vi.advanceTimersByTimeAsync(5)
    el.emit('pause')
    expect(await p).toBe('interrupted')
  })
})

describe('speed mode plumbing', () => {
  beforeEach(() => {
    vi.stubGlobal('Audio', FakeAudio)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const setup = async () => {
    const audio = new PhraseAudio(async () => Buffer.from([1]).toString('base64'))
    audio.unlock()
    return { audio, el: FakeAudio.last }
  }

  it('maps modes to rates', () => {
    expect(speedRate('normal')).toBe(1)
    expect(speedRate('slow')).toBe(SLOW_RATE)
  })

  it('plays the whole sentence, a word and a chunk at the mode rate', async () => {
    const { audio, el } = await setup()
    const word = { span: { startMs: 100, endMs: 300 }, kind: 'words' as const }
    const chunk = { span: { startMs: 100, endMs: 900 }, kind: 'chunks' as const }

    void playInMode(audio, 'slow', null)
    await vi.advanceTimersByTimeAsync(10)
    expect(el.playbackRate).toBe(SLOW_RATE)
    expect(el.currentTime).toBe(0)

    void playInMode(audio, 'slow', word)
    await vi.advanceTimersByTimeAsync(10)
    expect(el.playbackRate).toBe(SLOW_RATE)
    expect(el.currentTime).toBeCloseTo(0.1)

    void playInMode(audio, 'normal', chunk)
    await vi.advanceTimersByTimeAsync(10)
    expect(el.playbackRate).toBe(1)
    audio.stop()
  })

  it('pads a word by 60 ms in slow mode only', async () => {
    const word = { startMs: 100, endMs: 300 }
    expect(spanForMode(word, 'words', 'slow')).toEqual({ startMs: 100, endMs: 360 })
    expect(spanForMode(word, 'words', 'normal')).toEqual(word)
    expect(spanForMode(word, 'chunks', 'slow')).toEqual(word)
  })

  it('stretches the span timer with the rate', async () => {
    const { audio, el } = await setup()
    let end: unknown = null
    void playInMode(audio, 'slow', { span: { startMs: 0, endMs: 700 }, kind: 'chunks' }).then(
      (e) => (end = e),
    )
    await vi.advanceTimersByTimeAsync(500)
    expect(end).toBeNull()
    await vi.advanceTimersByTimeAsync(1000)
    expect(end).toBe('done')
    expect(el.playbackRate).toBe(SLOW_RATE)
  })
})
