import { useState } from 'react'
import type { PhraseRow } from '../../shared/types.ts'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { fetchAudio, gradePhrase, rowTimings, rowTranslation } from '../lib/phrases.ts'
import { describeDue, summarize, type Grade, type Review } from '../lib/review.ts'

/** Steps through the due phrases one at a time; each ends with Again or Got it. */
export function PracticeSession({
  phrases,
  onUpdated,
  onClose,
}: {
  phrases: PhraseRow[]
  onUpdated: (next: PhraseRow) => void
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Review[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now] = useState(() => new Date())
  const row = phrases[index]

  if (!row) {
    const summary = summarize(results)
    return (
      <section className="card center">
        <h2>Session done</h2>
        {summary.practised === 0 ? (
          <p>You skipped every phrase. They stay due.</p>
        ) : (
          <>
            <p>
              Practised {summary.practised} {summary.practised === 1 ? 'phrase' : 'phrases'}.
            </p>
            <p>
              {summary.nowKnown} now {summary.nowKnown === 1 ? 'counts' : 'count'} as Known.
            </p>
            {summary.nextDue && <p>Next due {describeDue(summary.nextDue, now)}.</p>}
          </>
        )}
        <button className="btn primary" onClick={onClose}>
          Back to History
        </button>
      </section>
    )
  }

  const grade = (g: Grade) => {
    setBusy(true)
    setError('')
    gradePhrase(row, g)
      .then((patch) => {
        onUpdated({ ...row, ...patch })
        setResults((r) => [...r, patch])
        setIndex(index + 1)
      })
      .catch((err: unknown) => setError((err as Error).message))
      .finally(() => setBusy(false))
  }

  return (
    <div>
      <section className="card">
        <h2>Review</h2>
        <p className="muted" role="status">
          Phrase {index + 1} of {phrases.length}
        </p>
        <div className="row">
          <button className="btn" onClick={() => setIndex(index + 1)}>
            Skip
          </button>
          <button className="btn" onClick={onClose}>
            Back to History
          </button>
        </div>
      </section>
      <PhraseSession
        key={row.id}
        english={row.english}
        targetLang={row.target_lang}
        translation={rowTranslation(row)}
        timings={rowTimings(row)}
        getAudio={() => fetchAudio(row.id)}
        practiceId={row.id}
        footer={
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => grade('again')}>
              Again
            </button>
            <button className="btn primary" disabled={busy} onClick={() => grade('got-it')}>
              Got it
            </button>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </div>
        }
      />
    </div>
  )
}
