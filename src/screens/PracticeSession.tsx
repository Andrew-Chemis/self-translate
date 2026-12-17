import { useState } from 'react'
import type { PhraseRow } from '../../shared/types.ts'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { fetchAudio, rowTimings, rowTranslation, setPracticeAgain } from '../lib/phrases.ts'

/** Steps through the flagged phrases one at a time with the full result view. */
export function PracticeSession({
  phrases,
  onUnflagged,
  onClose,
}: {
  phrases: PhraseRow[]
  onUnflagged: (id: string) => void
  onClose: () => void
}) {
  const [queue, setQueue] = useState(phrases)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const row = queue[index]

  if (!row) {
    return (
      <section className="card center">
        <h2>Practice again</h2>
        <p>Nothing left to practise. Nice work.</p>
        <button className="btn primary" onClick={onClose}>
          Back to History
        </button>
      </section>
    )
  }

  const unflag = () => {
    setBusy(true)
    setError('')
    setPracticeAgain(row.id, false)
      .then(() => {
        onUnflagged(row.id)
        const rest = queue.filter((r) => r.id !== row.id)
        setQueue(rest)
        setIndex(Math.min(index, Math.max(0, rest.length - 1)))
      })
      .catch((err: unknown) => setError((err as Error).message))
      .finally(() => setBusy(false))
  }

  return (
    <div>
      <section className="card">
        <h2>Practice again</h2>
        <p className="muted" role="status">
          Phrase {index + 1} of {queue.length}
        </p>
        <div className="row">
          <button className="btn" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            Previous
          </button>
          <button
            className="btn"
            disabled={index >= queue.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            Next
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
        footer={
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={unflag}>
              Done, unflag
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
