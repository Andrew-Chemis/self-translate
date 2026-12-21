import type { Span } from '../../shared/types.ts'

export const SLOW_RATE = 0.7

// A 0.1 s silent WAV used to unlock an <audio> element inside a user gesture (iOS Safari).
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA='

/** How a playback ended: to its end, stopped or replaced by the caller, or paused from outside. */
export type PlayEnd = 'done' | 'stopped' | 'interrupted'

/** Extra time after a span's expected end before a timer ends it, if no tick has. */
const SPAN_GRACE_MS = 150

export function base64ToBlobUrl(base64: string, type = 'audio/mpeg'): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return URL.createObjectURL(new Blob([bytes], { type }))
}

interface Run {
  finish(reason: PlayEnd, pause?: boolean): void
}

function whenSeekable(el: HTMLAudioElement): Promise<void> {
  if (el.readyState >= 1) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      el.removeEventListener('loadedmetadata', done)
      el.removeEventListener('error', done)
      resolve()
    }
    el.addEventListener('loadedmetadata', done)
    el.addEventListener('error', done)
  })
}

const nextFrame = (fn: () => void): (() => void) => {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(fn)
    return () => cancelAnimationFrame(id)
  }
  const id = setTimeout(fn, 16)
  return () => clearTimeout(id)
}

/**
 * Plays one phrase, or one span of it, on a single <audio> element that is created and
 * unlocked in the first tap and then reused: every later play is a seek by currentTime.
 * Slow play is playbackRate, not a second synthesis.
 */
export class PhraseAudio {
  private readonly getBase64: () => Promise<string>
  private element: HTMLAudioElement | null = null
  private url: string | null = null
  private srcSet = false
  private loading: Promise<void> | null = null
  private run: Run | null = null
  private generation = 0
  private ownPauses = 0
  private onTick: ((ms: number | null) => void) | null = null

  constructor(getBase64: () => Promise<string>) {
    this.getBase64 = getBase64
  }

  /** Called with the playback position while a play runs, and with null when it ends. */
  setOnTick(callback: ((ms: number | null) => void) | null): void {
    this.onTick = callback
  }

  /** Creates the element and unlocks it. Call synchronously inside a tap, before any await. */
  unlock(): void {
    this.ensureElement()
  }

  /**
   * Plays the whole phrase or one span and resolves when it ends. A later call replaces a
   * running one, which then resolves 'stopped'. Rejects when the browser blocks playback.
   */
  async playSpan(span: Span | null, rate: number): Promise<PlayEnd> {
    const el = this.ensureElement()
    const id = ++this.generation
    this.run?.finish('stopped', false)
    await this.load()
    if (id !== this.generation) return 'stopped'
    if (!this.srcSet) {
      el.src = this.url ?? ''
      this.srcSet = true
    }
    await whenSeekable(el)
    if (id !== this.generation) return 'stopped'
    el.defaultPlaybackRate = rate
    el.playbackRate = rate
    el.currentTime = (span?.startMs ?? 0) / 1000

    return new Promise<PlayEnd>((resolve, reject) => {
      const endSec = span ? span.endMs / 1000 : null
      let cancelFrame: (() => void) | null = null
      let timer: ReturnType<typeof setTimeout> | undefined
      const run: Run = {
        finish: (reason, pause = true) => {
          if (this.run !== run) return
          this.run = null
          cancelFrame?.()
          clearTimeout(timer)
          if (pause && !el.paused) {
            this.ownPauses += 1
            el.pause()
          }
          this.onTick?.(null)
          resolve(reason)
        },
      }
      const tick = () => {
        if (this.run !== run) return
        const ms = el.currentTime * 1000
        this.onTick?.(ms)
        if (endSec !== null && el.currentTime >= endSec) run.finish('done')
        else cancelFrame = nextFrame(tick)
      }
      this.run = run
      if (span) {
        const wait = (span.endMs - span.startMs) / rate + SPAN_GRACE_MS
        timer = setTimeout(() => run.finish('done'), wait)
      }
      el.play().then(
        () => {
          if (this.run === run) tick()
        },
        (err: unknown) => {
          if (this.run === run) {
            this.run = null
            clearTimeout(timer)
          }
          reject(err)
        },
      )
    })
  }

  /** Plays the whole phrase; `after` runs once if it plays to its end. */
  async play(rate: number, after?: () => void): Promise<void> {
    const end = await this.playSpan(null, rate)
    if (end === 'done') after?.()
  }

  stop(): void {
    this.generation += 1
    this.run?.finish('stopped')
  }

  dispose(): void {
    this.stop()
    this.element = null
    this.srcSet = false
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = null
    this.loading = null
  }

  private load(): Promise<void> {
    if (this.loading) return this.loading
    const load = this.getBase64().then((b64) => {
      // Disposed while loading: nothing would ever revoke the URL.
      if (this.loading === load) this.url = base64ToBlobUrl(b64)
      return undefined
    })
    this.loading = load
    // A failed load is forgotten, so the next tap asks again.
    load.catch(() => {
      if (this.loading === load) this.loading = null
    })
    return load
  }

  private ensureElement(): HTMLAudioElement {
    if (this.element) return this.element
    const el = new Audio()
    el.preservesPitch = true
    // Events count only while a real playback runs: the silent unlock clip, and the pauses this
    // class makes itself, must not look like the phrase ending.
    el.addEventListener('ended', () => this.run?.finish('done', false))
    el.addEventListener('pause', () => {
      if (this.ownPauses > 0) {
        this.ownPauses -= 1
        return
      }
      // At the end of the file a browser sends 'pause' just before 'ended'.
      this.run?.finish(el.ended ? 'done' : 'interrupted', false)
    })
    if (!this.url) {
      el.src = SILENT_WAV
      void el.play().catch(() => {})
    }
    this.element = el
    return el
  }
}

export function audioErrorMessage(err: unknown): string {
  if ((err as { name?: string })?.name === 'NotAllowedError') {
    return 'Your browser blocked playback. Tap play again.'
  }
  return 'The audio could not be played.'
}
