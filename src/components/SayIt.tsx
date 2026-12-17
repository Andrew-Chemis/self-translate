import { useEffect, useRef, useState } from 'react'
import { GRADE_LABEL, firstChunkHint, reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import {
  LANGUAGES,
  MAX_ENGLISH_CHARS,
  MAX_RECORD_SECONDS,
  type LangCode,
} from '../../shared/languages.ts'
import type { CheckVerdict, Translation } from '../../shared/types.ts'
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

import { Notice } from './Notice.tsx'
import { Recorder, TranscriptSlot } from './Recorder.tsx'
import { WordMarks } from './WordMarks.tsx'

const MEANING_TEXT: Record<CheckVerdict, string> = {
  correct: 'matches',
  close: 'close',
  off: 'does not match',
}

/**
 * Reverse practice, a mode of the phrase card: the English sentence is the prompt, the learner
 * says it (or types it) in the target language, and the text is checked for meaning and for
 * words recognised. The target text stays hidden until "See the answer".
 */
export function SayIt({
  english,
  targetLang,
  translation,
  anonymous,
  savedId,
  reviewMode = false,
  onSeeAnswer,
  onGraded,
}: {
  english: string
  targetLang: LangCode
  translation: Translation
  anonymous: boolean
  /** A saved phrase's id: the attempt counts as practice and feeds spaced review. */
  savedId?: string
  /** The docked bar grades the phrase, so this only stores the match and the practice. */
  reviewMode?: boolean
  onSeeAnswer: () => void
  onGraded?: (grade: SayItGrade) => void
}) {
  const lang = LANGUAGES[targetLang]
  const [phase, setPhase] = useState<Phase>('idle')
  const [partial, setPartial] = useState('')
  const [hint, setHint] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [outcome, setOutcome] = useState<SayItOutcome | null>(null)
  const [source, setSource] = useState<'voice' | 'typed'>('voice')
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS)
  const recorder = useRef<TranscribeRecorder | null>(null)

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [phase])

  // Practice and review are stored for signed-in users with a saved phrase; a failure is silent.
  // In Review the docked bar writes the review grade, so only the practice and the match go here.
  const store = (grade: SayItGrade, percent: number) => {
    if (anonymous || !savedId) return
    void (async () => {
      await recordPractice(savedId)
      if (!reviewMode) await gradePhraseById(savedId, reviewGradeFor(grade))
      await recordMatch(savedId, percent)
    })().catch(() => {})
  }

  const grade = async (text: string, from: 'voice' | 'typed') => {
    setPhase('grading')
    let check = null
    let note = ''
    try {
      check = await checkMeaning(english, text, targetLang, { anonymous })
    } catch (err) {
      note =
        err instanceof ApiRequestError && err.code.startsWith('cap_')
          ? err.message
          : 'The meaning check was unavailable, so this uses the words recognised only.'
    }
    const result = gradeAttempt(targetLang, translation, text, check)
    setOutcome(result)
    setSource(from)
    setNotice(note)
    setPhase('idle')
    store(result.grade, result.match.percent)
    onGraded?.(result.grade)
  }

  const start = () => {
    setError('')
    setNotice('')
    setOutcome(null)
    setPartial('')
    setTyping(false)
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
        await grade(heard.text, 'voice')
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

  const submitTyped = () => {
    const text = typed.trim()
    if (!text || busy) return
    setError('')
    setNotice('')
    setOutcome(null)
    void grade(text, 'typed')
  }

  const busy = phase !== 'idle' && phase !== 'recording'
  const status =
    phase === 'recording'
      ? `Listening · ${secondsLeft}s left`
      : phase === 'connecting'
        ? 'Connecting'
        : phase === 'finishing'
          ? 'Finishing'
          : phase === 'grading'
            ? 'Checking'
            : ''
  const hintText = `Starts with: ${firstChunkHint(targetLang, translation.natural, translation.gloss)}`

  return (
    <div className="sayit">
      <p className="sayit-instruction">Say it in {lang.label}.</p>
      <Recorder
        recording={phase === 'recording'}
        disabled={busy}
        onClick={phase === 'recording' ? stop : start}
        ariaLabel={phase === 'recording' ? 'Stop recording' : `Record your answer in ${lang.label}`}
        label={
          phase === 'connecting'
            ? 'Connecting'
            : phase === 'recording'
              ? 'Stop'
              : phase === 'finishing'
                ? 'Finishing'
                : phase === 'grading'
                  ? 'Checking'
                  : outcome
                    ? 'Try again'
                    : 'Record'
        }
        status={status}
        aside={
          <button className="btn small" onClick={() => setHint(true)} disabled={hint || busy}>
            Hint
          </button>
        }
      >
        {typing ? (
          <div className="slot-row">
            <TranscriptSlot text="" placeholder="">
              <textarea
                aria-label={`Type your answer in ${lang.label}`}
                lang={lang.bcp47}
                value={typed}
                maxLength={MAX_ENGLISH_CHARS}
                placeholder={`Type it in ${lang.label}`}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submitTyped()
                  }
                }}
              />
            </TranscriptSlot>
            <button className="btn primary" disabled={busy || !typed.trim()} onClick={submitTyped}>
              Check
            </button>
          </div>
        ) : (
          <TranscriptSlot
            lang={lang.bcp47}
            label={outcome ? (source === 'typed' ? 'You typed' : 'Heard as') : undefined}
            text={phase === 'recording' || phase === 'finishing' ? partial : (outcome?.heard ?? '')}
            placeholder={hint ? hintText : 'Your answer appears here.'}
          />
        )}
      </Recorder>

      <p className={`grade ${outcome ? `grade-${outcome.grade}` : ''}`} aria-live="polite">
        {outcome ? GRADE_LABEL[outcome.grade] : ''}
      </p>

      <div className="row sayit-actions">
        <button
          className="btn small"
          aria-pressed={typing}
          disabled={busy || phase === 'recording'}
          onClick={() => setTyping((t) => !t)}
        >
          {typing ? 'Say it aloud' : 'Type it instead'}
        </button>
        <button className="btn small" onClick={onSeeAnswer}>
          See the answer
        </button>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {outcome && <Graded outcome={outcome} lang={targetLang} />}
      <p className="muted small">
        We check the meaning of what the speech engine heard, so another correct way to say it
        counts. This does not judge pronunciation.
      </p>
    </div>
  )
}

function Graded({ outcome, lang }: { outcome: SayItOutcome; lang: LangCode }) {
  const { grade, check, match } = outcome
  return (
    <div className="heard">
      <p>
        Meaning: <strong>{check ? MEANING_TEXT[check.verdict] : 'not checked'}</strong>
        {check && (
          <>
            . You said: <span lang="en">{check.back_translation}</span>
          </>
        )}
      </p>
      {check?.note && <p className="muted small">{check.note}</p>}
      <p>
        Words recognised: <strong>{match.percent}%</strong>
      </p>
      <WordMarks
        words={match.words}
        lang={LANGUAGES[lang].bcp47}
        showMisses={grade !== 'correct'}
      />
    </div>
  )
}
