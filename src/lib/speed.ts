import type { Span } from '../../shared/types.ts'
import { SLOW_RATE } from './audio.ts'

export type SpeedMode = 'normal' | 'slow'

export const SPEED_KEY = 'self-translate.speed'
export const SPEEDS: ReadonlyArray<SpeedMode> = ['normal', 'slow']

/** Slow playback cuts a short word off a little early, so a word span runs this much longer. */
export const SLOW_WORD_PAD_MS = 60

export function isSpeed(value: unknown): value is SpeedMode {
  return value === 'normal' || value === 'slow'
}

export function speedRate(mode: SpeedMode): number {
  return mode === 'slow' ? SLOW_RATE : 1
}

/** The span to play for a word or chunk tap in this mode. */
export function spanForMode(span: Span, kind: 'words' | 'chunks', mode: SpeedMode): Span {
  if (mode !== 'slow' || kind !== 'words') return span
  return { startMs: span.startMs, endMs: span.endMs + SLOW_WORD_PAD_MS }
}

export function loadSpeed(storage: Pick<Storage, 'getItem'> | null): SpeedMode {
  try {
    const saved = storage?.getItem(SPEED_KEY)
    return isSpeed(saved) ? saved : 'normal'
  } catch {
    return 'normal'
  }
}

interface SpanPlayer<R> {
  playSpan(span: Span | null, rate: number): Promise<R>
}

/** The one place a tap becomes playback: the mode sets both the rate and the word padding. */
export function playInMode<R>(
  player: SpanPlayer<R>,
  mode: SpeedMode,
  target: { span: Span; kind: 'words' | 'chunks' } | null,
) {
  const span = target ? spanForMode(target.span, target.kind, mode) : null
  return player.playSpan(span, speedRate(mode))
}
