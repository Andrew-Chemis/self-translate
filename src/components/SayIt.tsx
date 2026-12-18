import { useState } from 'react'
import { wordPercent } from '../../shared/match.ts'
import { GRADE_LABEL, firstChunkHint, reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import type { CheckVerdict, Translation } from '../../shared/types.ts'
import { ApiRequestError, checkMeaning } from '../lib/api.ts'
import {
  NO_SPEECH_MESSAGE,
  gradePhraseById,
  recordMatch,
  recordPractice,
  transcriptOutcome,
} from '../lib/phrases.ts'
import { errorMessage } from '../lib/errors.ts'
import { PHASE_LABEL, useTranscribe, type TranscribePhase } from '../lib/useTranscribe.ts'
import { gradeAttempt, type SayItOutcome } from '../lib/sayIt.ts'
import { Notice } from './Notice.tsx'
import { CheckIcon, CrossIcon, NearIcon } from './Icons.tsx'
import { Recorder, TranscriptSlot } from './Recorder.tsx'
import { WordMarks } from './WordMarks.tsx'

const LABEL = { ...PHASE_LABEL, working: 'Checking' }

const MEANING_TEXT: Record<CheckVerdict, string> = {
  correct: 'matches',
  close: 'close',
  off: 'does not match',
}

const VERDICT_GRADE: Record<CheckVerdict, SayItGrade> = {
  correct: 'correct',
  close: 'close',
  off: 'try-again',
}

const SOURCE_LABEL = { typed: 'You typed', voice: 'Heard as' } as const

function recorderStatus(phase: TranscribePhase, secondsLeft: number): string {
  if (phase === 'recording') return `Listening · ${secondsLeft}s left`
  return phase === 'idle' ? '' : (LABEL[phase] ?? '')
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
  savedId?: string | undefined
  /** The docked bar grades the phrase, so this only stores the match and the practice. */
  reviewMode?: boolean
  onSeeAnswer: () => void
  onGraded?: ((grade: SayItGrade) => void) | undefined
}) {
  const lang = LANGUAGES[targetLang]
  const [hint, setHint] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [outcome, setOutcome] = useState<SayItOutcome | null>(null)
  const [source, setSource] = useState<'voice' | 'typed'>('voice')
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const {
    phase,
    setPhase,
    partial,
    secondsLeft,
    start: startRecording,
    stop,
  } = useTranscribe({
    anonymous,
    bcp47: lang.bcp47,
  })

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
    setPhase('working')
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
    setTyping(false)
    startRecording({
      onFinal: async (finalText) => {
        const heard = transcriptOutcome(finalText)
        if (!heard.text) {
          setPhase('idle')
          setError(heard.error || NO_SPEECH_MESSAGE)
          return
        }
        await grade(heard.text, 'voice')
      },
      onError: (err) => setError(errorMessage(err)),
    })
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
  const status = recorderStatus(phase, secondsLeft)
  const hintText = `Starts with: ${firstChunkHint(targetLang, translation.natural, translation.gloss)}`

  return (
    <div className="sayit">
      <p className="sayit-instruction">Say it in {lang.label}.</p>
      <Recorder
        recording={phase === 'recording'}
        disabled={busy}
        onClick={phase === 'recording' ? stop : start}
        ariaLabel={phase === 'recording' ? 'Stop recording' : `Record your answer in ${lang.label}`}
        label={LABEL[phase] ?? (outcome ? 'Try again' : 'Record')}
        status={status}
        dock={!reviewMode}
        dockOff={typing}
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
            label={outcome ? SOURCE_LABEL[source] : undefined}
            text={phase === 'recording' || phase === 'finishing' ? partial : (outcome?.heard ?? '')}
            placeholder={hint ? hintText : 'Your answer appears here.'}
          />
        )}
      </Recorder>

      <div className="grade-row">
        <GradeIcon grade={outcome?.grade} />
        <p className={`grade ${outcome ? `grade-${outcome.grade}` : ''}`} aria-live="polite">
          {outcome ? GRADE_LABEL[outcome.grade] : ''}
        </p>
      </div>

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
  const percent = wordPercent(match.words)
  // The heading already states the meaning when the check agrees with it.
  const meaningRepeatsGrade = check !== null && VERDICT_GRADE[check.verdict] === grade
  return (
    <div className="heard">
      <dl className="kv">
        {!meaningRepeatsGrade && (
          <>
            <dt>Meaning</dt>
            <dd>{check ? MEANING_TEXT[check.verdict] : 'not checked'}</dd>
          </>
        )}
        {check && (
          <>
            <dt>You said</dt>
            <dd lang="en">{check.back_translation}</dd>
          </>
        )}
        <dt>Words recognised</dt>
        <dd className="num">{percent}%</dd>
      </dl>
      <div className="meter" aria-hidden="true">
        <i style={{ width: `${percent}%` }} />
      </div>
      {check?.note && <p className="muted small">{check.note}</p>}
      <WordMarks
        words={match.words}
        lang={LANGUAGES[lang].bcp47}
        showMisses={grade !== 'correct'}
      />
      <p className="legend muted small">
        <span>
          <CheckIcon />
          Solid line: recognised
        </span>
        <span>
          <CrossIcon />
          Wavy line: missed
        </span>
      </p>
    </div>
  )
}

/** The grade's icon box is always mounted; it only becomes visible once there is a grade. */
function GradeIcon({ grade }: { grade: SayItGrade | undefined }) {
  return (
    <span className={grade ? 'gi on' : 'gi'} aria-hidden="true">
      {grade === 'correct' && <CheckIcon />}
      {grade === 'close' && <NearIcon />}
      {grade === 'try-again' && <CrossIcon />}
    </span>
  )
}
