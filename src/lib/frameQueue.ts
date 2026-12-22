/** Frames sent at once, then per tick; at 100 ms a frame, 4 per 100 ms is four times real time. */
const BACKLOG_PER_TICK = 4
const TICK_MS = 100

/**
 * Holds audio frames until the connection that carries them is open, then hands them over in
 * the order they were captured, a few per tick so the service never gets seconds of audio in
 * one burst, and passes every later frame straight through once the backlog is empty.
 */
export class FrameQueue<T> {
  private held: T[] = []
  private send: ((frame: T) => void) | null = null
  private draining = false
  private timer: ReturnType<typeof setInterval> | undefined

  push(frame: T): void {
    if (this.send && !this.draining) this.send(frame)
    else this.held.push(frame)
  }

  /** Delivers what was held, oldest first and paced, and switches to live delivery. */
  open(send: (frame: T) => void): void {
    this.send = send
    this.draining = true
    this.drain()
    if (this.held.length > 0) this.timer = setInterval(() => this.drain(), TICK_MS)
  }

  /** Stops a backlog that is still draining. */
  close(): void {
    clearInterval(this.timer)
    this.held = []
    this.draining = false
  }

  private drain(): void {
    const batch = this.held.splice(0, BACKLOG_PER_TICK)
    for (const frame of batch) this.send?.(frame)
    if (this.held.length === 0) {
      clearInterval(this.timer)
      this.draining = false
    }
  }

  /** How long the held frames still need to leave at the paced rate. */
  get drainMs(): number {
    return Math.ceil(this.held.length / BACKLOG_PER_TICK) * TICK_MS
  }

  get waiting(): number {
    return this.held.length
  }
}
