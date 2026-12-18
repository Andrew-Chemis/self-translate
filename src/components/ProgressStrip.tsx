import { useEffect, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { loadProgress, type Progress } from '../lib/phrases.ts'
import { EmptyState } from './EmptyState.tsx'
import { Skeleton } from './Skeleton.tsx'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Mount it with key={lang}. Sentences saved, how many are due, and the last seven days as dots. No streak to lose. */
export function ProgressStrip({ lang, onReview }: { lang: LangCode; onReview: () => void }) {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [failed, setFailed] = useState('')
  const [today] = useState(() => new Date())

  useEffect(() => {
    let current = true
    loadProgress(lang)
      .then((p) => current && setProgress(p))
      .catch((err: unknown) => current && setFailed((err as Error).message))
    return () => {
      current = false
    }
  }, [lang])

  if (failed) return <p className="muted small">{failed}</p>
  if (!progress) return <Skeleton lines={2} />

  if (progress.total === 0) {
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
        <strong>{progress.due}</strong> due
      </p>
      <ul className="week" aria-label="Practice days in the last 7 days">
        {progress.week.map((practised, i) => {
          const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i))
          const name = DAY_NAMES[day.getDay()]
          return (
            <li key={i} className={practised ? 'dot on' : 'dot'}>
              <span className="dot-mark" aria-hidden="true" />
              <span className="small muted">{name}</span>
              <span className="sr-only">{practised ? ' practised' : ' not practised'}</span>
            </li>
          )
        })}
      </ul>
      {progress.due > 0 ? (
        <button className="btn primary" onClick={onReview}>
          Review {progress.due} due
        </button>
      ) : (
        <p className="muted small">Nothing is due. Say a new sentence below.</p>
      )}
    </div>
  )
}
