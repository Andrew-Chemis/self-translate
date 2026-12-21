import { useRef } from 'react'
import type { LangCode } from '../../shared/languages.ts'
import type { MatchTarget } from '../../shared/match.ts'
import type { Part } from '../../shared/parts.ts'
import { describeDue } from './review.ts'

export interface TrackingTarget {
  lang: LangCode
  target: MatchTarget
  anonymous: boolean
  /** The key progress is kept under: a saved phrase's id, or a sample phrase's id for a visitor. */
  learnKey?: string | undefined
}

export interface LearnTracking {
  /** Saves one whole-phrase try at once; resolves to the note to show, or '' when nothing was saved. */
  trackFull(
    transcript: string,
    percent: number,
    opts: { typed: boolean; assembled?: boolean; missed: boolean; accepted?: boolean },
  ): Promise<string>
  /** Saves the end of a drill on one part. */
  trackDrill(part: Part, passed: boolean): Promise<void>
}

/**
 * Progress is saved the moment a check ends; the learning code loads only when it is needed. A
 * failed save never blocks the check.
 */
export function useLearnTracking(target: TrackingTarget | undefined): LearnTracking {
  // Parts drilled to a pass since the last whole-phrase try; the drill already rated them.
  const drilled = useRef(new Set<string>())
  const load = async () => {
    if (!target?.learnKey) return null
    const learn = await import('./learn.ts')
    return { learn, key: target.learnKey, store: learn.learnStore(target.anonymous) }
  }
  return {
    async trackFull(transcript, percent, { typed, assembled = false, missed, accepted = false }) {
      try {
        const t = await load()
        if (!t || !target) return ''
        const recorded = await t.learn.recordFullAttempt(t.store, {
          lang: target.lang,
          phraseKey: t.key,
          translation: target.target,
          transcript,
          matchPercent: percent,
          drilled: drilled.current,
          typed,
          assembled,
          accepted,
        })
        drilled.current = new Set()
        const at = recorded.nextDue?.at
        return missed && at
          ? `Progress saved. The misses come back ${describeDue(at, new Date())}.`
          : 'Progress saved.'
      } catch {
        return ''
      }
    },
    async trackDrill(part, passed) {
      try {
        const t = await load()
        if (!t || !target) return
        await t.learn.recordDrill(t.store, {
          lang: target.lang,
          phraseKey: t.key,
          translation: target.target,
          part,
          heard: passed,
        })
        if (passed) drilled.current.add(part.id)
      } catch {
        // see trackFull
      }
    },
  }
}
