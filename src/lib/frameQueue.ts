/**
 * Holds audio frames until the connection that carries them is open, then hands them over in
 * the order they were captured and passes every later frame straight through.
 */
export class FrameQueue<T> {
  private held: T[] = []
  private send: ((frame: T) => void) | null = null

  push(frame: T): void {
    if (this.send) this.send(frame)
    else this.held.push(frame)
  }

  /** Delivers what was held, oldest first, and switches to live delivery. */
  open(send: (frame: T) => void): void {
    const backlog = this.held
    this.held = []
    for (const frame of backlog) send(frame)
    this.send = send
  }

  get waiting(): number {
    return this.held.length
  }
}
