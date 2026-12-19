import { useEffect, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { streakOf } from '../lib/companion.ts'
import { loadDue, type DueCount } from '../lib/dueCount.ts'
import { learnStore } from '../lib/learn.ts'
import { loadProgress, type Progress } from '../lib/phrases.ts'
import { weekDots } from '../lib/review.ts'
import { EmptyState } from './EmptyState.tsx'
import { Skeleton } from './Skeleton.tsx'
import { WeekDots } from './WeekDots.tsx'

interface Loaded {
  progress: Progress
  due: DueCount
  streak: number
  week: boolean[]
}

/** Mount it with key={lang}. Sentences saved, the one due count and the streak, with a way into Today. */
export function ProgressStrip({ lang, onToday }: { lang: LangCode; onToday: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState('')
  const [today] = useState(() => new Date())

  useEffect(() => {
    let current = true
    Promise.all([
      loadProgress(lang),
      loadDue(lang, false, new Date()),
      learnStore(false).finishedDays(),
    ])
      .then(([progress, due, days]) => {
        if (current)
          setLoaded({ progress, due, streak: streakOf(days, today), week: weekDots(days, today) })
      })
      .catch((err: unknown) => current && setFailed((err as Error).message))
    return () => {
      current = false
    }
  }, [lang, today])

  if (failed) return <p className="muted small">{failed}</p>
  if (!loaded) return <Skeleton lines={2} />
  const { progress, due, streak, week } = loaded

  if (progress.total === 0 && due.total === 0) {
    return (
      <EmptyState title="No sentences yet.">
        Say one in English below. You will hear it in {LANGUAGES[lang].label}, and it is saved here
        for review.
      </EmptyState>
    )
  }

  return (
    <div className="progress">
      <p>
        <strong>{progress.total}</strong> {progress.total === 1 ? 'sentence' : 'sentences'} saved
        {' · '}
        <strong>{due.total}</strong> due
        {' · '}
        <strong>{streak}</strong>-day streak
      </p>
      <WeekDots days={week} today={today} />
      {due.total > 0 ? (
        <button className="btn primary" onClick={onToday}>
          Review {due.total} due in Today
        </button>
      ) : (
        <p className="muted small">Nothing is due. Say a new sentence below.</p>
      )}
    </div>
  )
}
