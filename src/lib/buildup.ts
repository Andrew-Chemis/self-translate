import type { Span } from '../../shared/types.ts'
import type { PlayEnd } from './audio.ts'

/** The repeat pause is this many times the span just heard, plus a fixed allowance. */
export const PAUSE_FACTOR = 1.5
export const PAUSE_EXTRA_MS = 600

export interface BuildStep {
  /** First and last chunk of this step; `from` is the chunk being added. */
  from: number
  to: number
  span: Span
  pauseMs: number
}

/** Back-chaining: the last chunk, then the last two, and so on to the whole sentence. */
export function buildUpSteps(chunks: ReadonlyArray<Span>): BuildStep[] {
  const last = chunks[chunks.length - 1]
  if (!last) return []
  const steps: BuildStep[] = []
  for (let from = chunks.length - 1; from >= 0; from--) {
    const first = chunks[from] as Span
    const span = { startMs: first.startMs, endMs: last.endMs }
    steps.push({
      from,
      to: chunks.length - 1,
      span,
      pauseMs: Math.round((span.endMs - span.startMs) * PAUSE_FACTOR) + PAUSE_EXTRA_MS,
    })
  }
  return steps
}

/** A cancel switch that also wakes a sleep in progress. */
export class Canceller {
  cancelled = false
  private wake: (() => void) | null = null

  cancel(): void {
    this.cancelled = true
    this.wake?.()
  }

  /** Resolves true after `ms`, or false at once if cancelled. */
  sleep(ms: number): Promise<boolean> {
    if (this.cancelled) return Promise.resolve(false)
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.wake = null
        resolve(true)
      }, ms)
      this.wake = () => {
        clearTimeout(timer)
        this.wake = null
        resolve(false)
      }
    })
  }
}

export type BuildPhase = 'listen' | 'repeat'

export async function runBuildUp(opts: {
  steps: ReadonlyArray<BuildStep>
  play(span: Span): Promise<PlayEnd>
  cancel: Canceller
  onStep(step: number | null, phase: BuildPhase | null): void
}): Promise<'done' | 'stopped'> {
  const { steps, play, cancel, onStep } = opts
  for (const [i, step] of steps.entries()) {
    if (cancel.cancelled) break
    onStep(i, 'listen')
    const end = await play(step.span)
    if (end !== 'done' || cancel.cancelled) break
    onStep(i, 'repeat')
    if (!(await cancel.sleep(step.pauseMs))) break
    if (i === steps.length - 1) {
      onStep(null, null)
      return 'done'
    }
  }
  onStep(null, null)
  return 'stopped'
}
