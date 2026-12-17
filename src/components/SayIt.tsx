import { useEffect, useRef, useState } from 'react'
import { GRADE_LABEL, firstChunkHint, reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import type { Translation } from '../../shared/types.ts'
import { ApiRequestError, checkMeaning, getTranscribeUrl } from '../lib/api.ts'
import {
  NO_SPEECH_MESSAGE,
  gradePhraseById,
  recordMatch,
  recordPractice,
  transcriptOutcome,
} from '../lib/phrases.ts'
import { RecorderError, TranscribeRecorder } from '../lib/recorder.ts'
import { gradeAttempt, type SayItOutcome } from '../lib/sayIt.ts'

type Phase = 'idle' | 'connecting' | 'recording' | 'finishing' | 'grading'

function messageFor(err: unknown): string {
  if (err instanceof ApiRequestError || err instanceof RecorderError) return err.message
  return 'Something went wrong. Please try again.'
}

/**
 * Reverse practice: the English sentence is the prompt, the learner says it in the target
 * language, and the transcript is graded two ways. The target text stays hidden until graded.
 */
export function SayIt({
  english,
  targetLang,
  translation,
  anonymous,
  savedId,
  onClose,
  onNext,
}: {
  english: string
  targetLang: LangCode
  translation: Translation
  anonymous: boolean
  /** A saved phrase's id: the attempt counts as practice and feeds spaced review. */
  savedId?: string
  onClose?: () => void
  onNext?: () => void
}) {
  const lang = LANGUAGES[targetLang]
  const [phase, setPhase] = useState<Phase>('idle')
  const [partial, setPartial] = useState('')
  const [hint, setHint] = useState(false)
  const [error, setError] = useState('')
  const [outcome, setOutcome] = useState<SayItOutcome | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS)
  const recorder = useRef<TranscribeRecorder | null>(null)

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [phase])

  // Practice and review are stored for signed-in users with a saved phrase; a failure is silent.
  const store = (grade: SayItGrade, percent: number) => {
    if (anonymous || !savedId) return
    void (async () => {
      await recordPractice(savedId)
      await gradePhraseById(savedId, reviewGradeFor(grade))
      await recordMatch(savedId, percent)
    })().catch(() => {})
  }

  const grade = async (transcript: string) => {
    setPhase('grading')
    let check = null
    let note = ''
    try {
      check = await checkMeaning(english, transcript, targetLang, { anonymous })
    } catch (err) {
      note =
        err instanceof ApiRequestError && err.code.startsWith('cap_')
          ? err.message
          : 'The meaning check was unavailable, so this uses the word match only.'
    }
    const result = gradeAttempt(targetLang, translation, transcript, check)
    setOutcome(result)
    setError(note)
    setPhase('idle')
    store(result.grade, result.match.percent)
  }

  const start = () => {
    setError('')
    setOutcome(null)
    setPartial('')
    setPhase('connecting')
    // The recorder's audio setup runs synchronously up to its first await, so this stays in the tap.
    TranscribeRecorder.start({
      fetchUrl: () => getTranscribeUrl(anonymous, lang.bcp47),
      onPartial: setPartial,
      maxSeconds: MAX_RECORD_SECONDS,
      onAutoStop: () => setPhase('finishing'),
    })
      .then((rec) => {
        recorder.current = rec
        setSecondsLeft(MAX_RECORD_SECONDS)
        setPhase('recording')
        return rec.done
      })
      .then(async (finalText) => {
        recorder.current = null
        const heard = transcriptOutcome(finalText)
        if (!heard.text) {
          setPhase('idle')
          setError(heard.error || NO_SPEECH_MESSAGE)
          return
        }
        await grade(heard.text)
      })
      .catch((err: unknown) => {
        recorder.current = null
        setPhase('idle')
        setError(messageFor(err))
      })
  }

  const stop = () => {
    setPhase('finishing')
    void recorder.current?.stop()
  }

  const busy = phase !== 'idle' && phase !== 'recording'

  return (
    <section className="card sayit">
      <h2>Say it</h2>
      <p className="muted small">
        Say this sentence in {lang.label}. You are graded on the words the speech engine heard and
        on whether the meaning matches, so another good way to say it still counts.
      </p>
      <p lang="en" className="sayit-prompt">
        {english}
      </p>

      {!outcome && (
        <div className="row">
          <button
            className={phase === 'recording' ? 'record active' : 'record'}
            disabled={busy}
            onClick={phase === 'recording' ? stop : start}
            aria-label={
              phase === 'recording' ? 'Stop recording' : `Record your answer in ${lang.label}`
            }
          >
            {phase === 'connecting'
              ? 'Connecting'
              : phase === 'recording'
                ? 'Stop'
                : phase === 'finishing'
                  ? 'Finishing'
                  : phase === 'grading'
                    ? 'Checking'
                    : 'Record'}
          </button>
          <button className="btn small" onClick={() => setHint(true)} disabled={hint}>
            Hint
          </button>
        </div>
      )}
      <p className="muted small" aria-live="polite">
        {phase === 'recording' ? `Listening, ${secondsLeft}s left. ${partial}` : ''}
      </p>
      {hint && !outcome && (
        <p className="muted" lang={lang.bcp47}>
          Starts with: {firstChunkHint(targetLang, translation.natural, translation.gloss)}
        </p>
      )}
      {error && (
        <p role={outcome ? 'status' : 'alert'} className={outcome ? 'notice' : 'error'}>
          {error}
        </p>
      )}

      {outcome && <Graded outcome={outcome} lang={targetLang} />}

      <div className="row">
        {outcome && (
          <button className="btn" onClick={start}>
            Try again
          </button>
        )}
        {outcome && onNext && (
          <button className="btn primary" onClick={onNext}>
            Next phrase
          </button>
        )}
        {onClose && (
          <button className="btn" onClick={onClose}>
            Back
          </button>
        )}
      </div>
    </section>
  )
}

function Graded({ outcome, lang }: { outcome: SayItOutcome; lang: LangCode }) {
  const { grade, check, match, heard } = outcome
  return (
    <div className="heard" aria-live="polite">
      <p className={`grade grade-${grade}`}>{GRADE_LABEL[grade]}</p>
      {check && (
        <p>
          You said: <strong lang="en">{check.back_translation}</strong>
        </p>
      )}
      <p className="heard-words" lang={LANGUAGES[lang].bcp47}>
        {match.words.map((w, i) => (
          <span
            key={i}
            className={w.matched === null ? undefined : w.matched ? 'word-hit' : 'word-miss'}
          >
            {w.text}
            {w.matched === false && <span className="sr-only"> (missed)</span>}{' '}
          </span>
        ))}
      </p>
      <p>
        Heard as: <strong lang={LANGUAGES[lang].bcp47}>{heard}</strong>
      </p>
      {check?.note && <p className="muted">{check.note}</p>}
      <p className="muted small">
        Green words were heard, red words were missed. This shows what the speech engine understood,
        not how well you pronounced it.
      </p>
    </div>
  )
}
