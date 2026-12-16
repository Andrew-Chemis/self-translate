export const SLOW_RATE = 0.7

// A 0.1 s silent WAV used to unlock an <audio> element inside a user gesture (iOS Safari).
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA='

export function base64ToBlobUrl(base64: string, type = 'audio/mpeg'): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return URL.createObjectURL(new Blob([bytes], { type }))
}

/**
 * Plays one phrase, optionally slowed with playbackRate (no second synthesis).
 * `play` must be called from a click handler: the element is created and unlocked
 * synchronously there, before the audio is fetched.
 */
export class PhraseAudio {
  private readonly getBase64: () => Promise<string>
  private element: HTMLAudioElement | null = null
  private url: string | null = null
  private loading: Promise<void> | null = null
  private onEnded: (() => void) | null = null
  private after: (() => void) | null = null

  constructor(getBase64: () => Promise<string>) {
    this.getBase64 = getBase64
  }

  /** Notified whenever playback stops, by ending or by pause. */
  setOnEnded(callback: (() => void) | null): void {
    this.onEnded = callback
  }

  /** `after` runs once, when this playback ends (used to chain the learner's attempt). */
  async play(rate: number, after?: () => void): Promise<void> {
    this.after = after ?? null
    const el = this.ensureElement()
    if (!this.url) {
      this.loading ??= this.getBase64().then((b64) => {
        this.url = base64ToBlobUrl(b64)
      })
      await this.loading
      el.pause()
      el.src = this.url ?? ''
    }
    el.currentTime = 0
    el.defaultPlaybackRate = rate
    el.playbackRate = rate
    await el.play()
  }

  stop(): void {
    this.element?.pause()
  }

  dispose(): void {
    this.stop()
    this.element = null
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = null
  }

  private ensureElement(): HTMLAudioElement {
    if (this.element) return this.element
    const el = new Audio()
    el.preservesPitch = true
    el.addEventListener('ended', () => {
      const next = this.after
      this.after = null
      this.onEnded?.()
      next?.()
    })
    el.addEventListener('pause', () => this.onEnded?.())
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
