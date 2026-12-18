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
export function buildUpSteps(chunks: ReadonlyArray<Span>, rate = 1): BuildStep[] {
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
      // Slow playback takes longer to hear and to say back, so the pause stretches with it.
      pauseMs: Math.round(((span.endMs - span.startMs) * PAUSE_FACTOR + PAUSE_EXTRA_MS) / rate),
    })
  }
  return steps
}

export type Wake = 'elapsed' | 'continue' | 'repeat' | 'cancelled'

/** A cancel switch that also wakes a wait in progress, and tells it why. */
export class Canceller {
  cancelled = false
  private wake: ((why: Wake) => void) | null = null

  cancel(): void {
    this.cancelled = true
    this.wake?.('cancelled')
  }

  /** Ends a wait early so the next step starts. Does nothing when nothing is waiting. */
  proceed(): void {
    this.wake?.('continue')
  }

  /** Ends a wait early so the same step plays again. Does nothing when nothing is waiting. */
  again(): void {
    this.wake?.('repeat')
  }

  /** Resolves after `ms` (or only when woken, if `ms` is null), or at once when cancelled. */
  wait(ms: number | null): Promise<Wake> {
    if (this.cancelled) return Promise.resolve('cancelled')
    return new Promise((resolve) => {
      const timer =
        ms === null
          ? undefined
          : setTimeout(() => {
              this.wake = null
              resolve('elapsed')
            }, ms)
      this.wake = (why) => {
        clearTimeout(timer)
        this.wake = null
        resolve(why)
      }
    })
  }

  /** Resolves true after `ms`, or false at once if cancelled. */
  async sleep(ms: number): Promise<boolean> {
    const why = await this.wait(ms)
    return why === 'elapsed' || why === 'continue'
  }
}

export type BuildPhase = 'listen' | 'repeat'

export async function runBuildUp(opts: {
  steps: ReadonlyArray<BuildStep>
  play(span: Span): Promise<PlayEnd>
  cancel: Canceller
  onStep(step: number | null, phase: BuildPhase | null): void
  /** True waits for a tap (proceed or again) instead of the timer. Read at each step. */
  manual?: () => boolean
}): Promise<'done' | 'stopped'> {
  const { steps, play, cancel, onStep, manual } = opts
  let i = 0
  while (i < steps.length) {
    const step = steps[i] as BuildStep
    if (cancel.cancelled) break
    onStep(i, 'listen')
    // oxlint-disable-next-line eslint/no-await-in-loop -- steps play strictly one after another
    const end = await play(step.span)
    if (end !== 'done' || cancel.cancelled) break
    onStep(i, 'repeat')
    // oxlint-disable-next-line eslint/no-await-in-loop -- the pause follows the step it belongs to
    const why = await cancel.wait(manual?.() ? null : step.pauseMs)
    if (why === 'cancelled') break
    if (why === 'repeat') continue
    if (i === steps.length - 1) {
      onStep(null, null)
      return 'done'
    }
    i += 1
  }
  onStep(null, null)
  return 'stopped'
}
