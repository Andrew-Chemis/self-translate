import type { Span } from '../../shared/types.ts'
import type { PlayEnd } from './audio.ts'

/** The repeat pause is this many times the span just heard, plus a fixed allowance. */
const PAUSE_FACTOR = 1.5
const PAUSE_EXTRA_MS = 600

interface BuildStep {
  /** First and last chunk of this step; `from` is the chunk being added. */
  from: number
  to: number
  span: Span
  pauseMs: number
}

/** Back-chaining: the last chunk, then the last two, and so on to the whole sentence, or down to chunk `minFrom`. */
export function buildUpSteps(chunks: ReadonlyArray<Span>, rate = 1, minFrom = 0): BuildStep[] {
  const last = chunks[chunks.length - 1]
  if (!last) return []
  const steps: BuildStep[] = []
  for (let from = chunks.length - 1; from >= minFrom; from--) {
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

type Wake = 'elapsed' | 'continue' | 'repeat' | 'cancelled'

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

type BuildPhase = 'listen' | 'repeat'

export interface BuildState {
  step: number
  total: number
  phase: BuildPhase
  /** The chunk being added in this step, and the last chunk. */
  from: number
  to: number
}

function stateOf(step: BuildStep, index: number, total: number, phase: BuildPhase): BuildState {
  return { step: index, total, phase, from: step.from, to: step.to }
}

export async function runBuildUp(opts: {
  steps: ReadonlyArray<BuildStep>
  play(span: Span): Promise<PlayEnd>
  cancel: Canceller
  /** The step now running, or null when Build up has ended. */
  onStep(state: BuildState | null): void
  /** True waits for a tap (proceed or again) instead of the timer. Read at each step. */
  manual?: () => boolean
}): Promise<'done' | 'stopped'> {
  const { steps, play, cancel, onStep, manual } = opts
  let i = 0
  while (i < steps.length) {
    const step = steps[i] as BuildStep
    if (cancel.cancelled) break
    onStep(stateOf(step, i, steps.length, 'listen'))
    // oxlint-disable-next-line eslint/no-await-in-loop -- steps play strictly one after another
    const end = await play(step.span)
    if (end !== 'done' || cancel.cancelled) break
    onStep(stateOf(step, i, steps.length, 'repeat'))
    // oxlint-disable-next-line eslint/no-await-in-loop -- the pause follows the step it belongs to
    const why = await cancel.wait(manual?.() ? null : step.pauseMs)
    if (why === 'cancelled') break
    if (why === 'repeat') continue
    if (i === steps.length - 1) {
      onStep(null)
      return 'done'
    }
    i += 1
  }
  onStep(null)
  return 'stopped'
}

/** The step cue shown while Build up runs, and the line that follows a finished run. */
export function buildStatus(build: BuildState | null, buildDone: boolean): string {
  if (build) {
    return `Step ${build.step + 1} of ${build.total} · ${build.phase === 'listen' ? 'Listen' : 'Your turn'}`
  }
  return buildDone ? 'Built up: now say the whole sentence.' : ''
}
