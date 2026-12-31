import { useState } from 'react'
import type { PhraseRow } from '../../shared/types.ts'
import { reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { ActionBar } from '../components/ActionBar.tsx'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { StepHeading } from '../components/StepHeading.tsx'
import { fetchAudio, gradePhrase, rowTimings, rowTranslation } from '../lib/phrases.ts'
import { describeDue, type Grade } from '../lib/review.ts'

/** Steps through the due phrases one at a time; each ends with Again or Got it. */
export function PracticeSession({
  phrases,
  first,
  total,
  onAnswered,
  onClose,
}: {
  phrases: PhraseRow[]
  /** Where these sentences start in the session's one counter, and its total. */
  first: number
  total: number
  onAnswered: () => void
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<{ id: string; grade: Grade } | null>(null)
  const [lastNote, setLastNote] = useState('')
  const row = phrases[index]

  if (!row) return null

  const advance = () => (index + 1 < phrases.length ? setIndex(index + 1) : onClose())

  const grade = (g: Grade) => {
    setBusy(true)
    setError('')
    gradePhrase(row, g)
      .then((patch) => {
        onAnswered()
        setLastNote(`Last phrase: back ${describeDue(patch.next_review_at, new Date())}.`)
        advance()
      })
      .catch((err: unknown) => setError((err as Error).message))
      .finally(() => setBusy(false))
  }

  const suggested = suggestion?.id === row.id ? suggestion.grade : null

  return (
    <div>
      <StepHeading key={row.id}>
        Sentence {first + index} of {total}
      </StepHeading>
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
        onSayItGraded={(g: SayItGrade) => {
          onAnswered()
          setSuggestion({ id: row.id, grade: reviewGradeFor(g) })
        }}
        onAnswerSeen={() =>
          setSuggestion((s) => (s?.id === row.id ? s : { id: row.id, grade: 'again' }))
        }
      />
      <button className="btn wide" disabled={busy} onClick={advance}>
        Skip
      </button>
      {error && <Notice kind="error">{error}</Notice>}
      <ActionBar status={lastNote || (suggested ? '' : 'Say it, then mark it.')}>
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
