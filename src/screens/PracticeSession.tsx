import { useState } from 'react'
import type { PhraseRow } from '../../shared/types.ts'
import { reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { ActionBar } from '../components/ActionBar.tsx'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { fetchAudio, gradePhrase, rowTimings, rowTranslation } from '../lib/phrases.ts'
import { describeDue, summarize, type Grade, type Review } from '../lib/review.ts'

/** Steps through the due phrases one at a time; each ends with Again or Got it. */
export function PracticeSession({
  phrases,
  onUpdated,
  onClose,
  closeLabel = 'Back to History',
  counterLabel = 'Phrase',
}: {
  phrases: PhraseRow[]
  onUpdated: (next: PhraseRow) => void
  onClose: () => void
  closeLabel?: string
  /** What the one counter calls a phrase of this session. */
  counterLabel?: string
}) {
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Review[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<{ id: string; grade: Grade } | null>(null)
  const [lastNote, setLastNote] = useState('')
  const [now] = useState(() => new Date())
  const row = phrases[index]

  if (!row) {
    const summary = summarize(results)
    return (
      <section className="card center">
        <h2>Session done</h2>
        {summary.practiced === 0 ? (
          <p>You skipped every phrase. They stay due.</p>
        ) : (
          <>
            <p>
              Practiced {summary.practiced} {summary.practiced === 1 ? 'phrase' : 'phrases'}.
            </p>
            <p>
              {summary.nowKnown} now {summary.nowKnown === 1 ? 'counts' : 'count'} as Known.
            </p>
            {summary.nextDue && <p>Next due {describeDue(summary.nextDue, now)}.</p>}
          </>
        )}
        <button className="btn primary" onClick={onClose}>
          {closeLabel}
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
        setLastNote(`Last phrase: back ${describeDue(patch.next_review_at, new Date())}.`)
        setIndex(index + 1)
      })
      .catch((err: unknown) => setError((err as Error).message))
      .finally(() => setBusy(false))
  }

  const suggested = suggestion?.id === row.id ? suggestion.grade : null

  return (
    <div>
      <section className="card">
        <h2>Review</h2>
        <output className="muted">
          {counterLabel} {index + 1} of {phrases.length}
        </output>
        <div className="row">
          <button className="btn" onClick={() => setIndex(index + 1)}>
            Skip
          </button>
          <button className="btn" onClick={onClose}>
            {closeLabel}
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
        initialMode="say"
        reviewMode
        onSayItGraded={(g: SayItGrade) => setSuggestion({ id: row.id, grade: reviewGradeFor(g) })}
      />
      {error && <Notice kind="error">{error}</Notice>}
      <ActionBar
        status={suggested ? lastNote : 'Say the phrase first; then mark it Again or Got it.'}
      >
        <button
          className={suggested === 'again' ? 'btn primary' : 'btn'}
          aria-pressed={suggested === 'again'}
          style={{ visibility: suggested ? 'visible' : 'hidden' }}
          disabled={busy || !suggested}
          onClick={() => grade('again')}
        >
          Again
        </button>
        <button
          className={suggested === 'again' ? 'btn' : 'btn primary'}
          aria-pressed={suggested === 'got-it'}
          style={{ visibility: suggested ? 'visible' : 'hidden' }}
          disabled={busy || !suggested}
          onClick={() => grade('got-it')}
        >
          Got it
        </button>
      </ActionBar>
    </div>
  )
}
