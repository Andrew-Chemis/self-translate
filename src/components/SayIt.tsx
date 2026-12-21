import { useEffect, useMemo, useRef, useState } from 'react'
import { firstChunkHint, reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { missedSounds } from '../../shared/sounds.ts'
import type { CheckVerdict, Timings, Translation } from '../../shared/types.ts'
import { chunkBank } from '../../shared/wordBank.ts'
import { ApiRequestError, checkMeaning } from '../lib/api.ts'
import {
  NO_SPEECH_MESSAGE,
  gradePhraseById,
  recordMatch,
  recordPractice,
  transcriptOutcome,
} from '../lib/phrases.ts'
import { speechErrorMessage } from '../lib/errors.ts'
import { PHASE_LABEL, useTranscribe, type TranscribePhase } from '../lib/useTranscribe.ts'
import type { PhraseAudio } from '../lib/audio.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { gradeAttempt, gradeText, type AnswerSource, type SayItOutcome } from '../lib/sayIt.ts'
import { useLearnTracking, type LearnTracking } from '../lib/useLearnTracking.ts'
import { CheckNote } from './CheckNote.tsx'
import { NotHeard } from './NotHeard.tsx'
import { WordBank } from './WordBank.tsx'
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

const SOURCE_LABEL: Record<AnswerSource, string> = {
  typed: 'You typed',
  voice: 'Heard as',
  bank: 'You placed',
}

/** The verb for words matched in an answer: heard, typed or placed. */
const SOURCE_VERB: Record<AnswerSource, 'heard' | 'typed' | 'placed'> = {
  typed: 'typed',
  voice: 'heard',
  bank: 'placed',
}

/**
 * Practice and review are stored for signed-in users with a saved phrase; a failure is silent. In
 * Review the docked bar writes the review grade, so only the practice and the match go here.
 */
function storeResult(
  to: { savedId: string | undefined; reviewMode: boolean; assembled: boolean },
  result: SayItOutcome,
) {
  const { savedId, reviewMode, assembled } = to
  if (!savedId) return
  void (async () => {
    await recordPractice(savedId)
    // Pieces handed over by the bank show recognition, not recall: no grade and no match saved.
    if (assembled) return
    if (!reviewMode) await gradePhraseById(savedId, reviewGradeFor(result.grade))
    await recordMatch(savedId, result.match.percent)
  })().catch(() => {})
}

function trackResult(tracking: LearnTracking, result: SayItOutcome, from: AnswerSource) {
  const accepted = result.grade === 'correct'
  const missed = !accepted && result.match.words.some((w) => w.matched === false)
  return tracking.trackFull(result.heard, result.match.percent, {
    typed: from !== 'voice',
    assembled: from === 'bank',
    missed,
    accepted,
  })
}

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
  timings = null,
  getTarget,
  learnKey,
  onBuildFrom,
  onSeeAnswer,
  onGraded,
  onRecord,
}: {
  english: string
  targetLang: LangCode
  translation: Translation
  anonymous: boolean
  /** A saved phrase's id: the attempt counts as practice and feeds spaced review. */
  savedId?: string | undefined
  /** The docked bar grades the phrase, so this only stores the match and the practice. */
  reviewMode?: boolean
  /** Word spans of the phrase audio, for the slow clip of a word in the drill. */
  timings?: Timings | null | undefined
  getTarget: () => PhraseAudio
  /** The key progress is kept under: a saved phrase's id, or a sample phrase's id for a visitor. */
  learnKey?: string | undefined
  /** Starts Build up at a chunk, offered when the answer stopped before the end. */
  onBuildFrom?: ((chunk: number) => void) | undefined
  onSeeAnswer: () => void
  onGraded?: ((grade: SayItGrade) => void) | undefined
  /** Stops the app's own audio, so the microphone does not hear it. */
  onRecord?: (() => void) | undefined
}) {
  const lang = LANGUAGES[targetLang]
  const [hint, setHint] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [outcome, setOutcome] = useState<SayItOutcome | null>(null)
  const [source, setSource] = useState<AnswerSource>('voice')
  const [fromBank, setFromBank] = useState(false)
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [saved, setSaved] = useState('')
  const tracking = useLearnTracking({
    lang: targetLang,
    target: translation,
    anonymous,
    learnKey,
  })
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

  const grade = async (text: string, from: AnswerSource) => {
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
    const result = gradeAttempt(targetLang, translation, text, check, from)
    setOutcome(result)
    setSource(from)
    setNotice(note)
    setSaved('')
    setPhase('idle')
    storeResult(
      { savedId: anonymous ? undefined : savedId, reviewMode, assembled: from === 'bank' },
      result,
    )
    void trackResult(tracking, result, from).then(setSaved)
    onGraded?.(result.grade)
  }

  const start = () => {
    onRecord?.()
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
      onError: (err) => setError(speechErrorMessage(err, 'Or choose Type it instead.')),
    })
  }

  const submitTyped = () => {
    const text = typed.trim()
    if (!text || busy) return
    setError('')
    setNotice('')
    setOutcome(null)
    void grade(text, fromBank ? 'bank' : 'typed')
  }

  // The grade opens in view: the words not heard sit below it and would otherwise be past the docked bar.
  const gradeRow = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!outcome) return
    const quiet = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    gradeRow.current?.scrollIntoView?.({ behavior: quiet ? 'auto' : 'smooth', block: 'start' })
  }, [outcome])

  const busy = phase !== 'idle' && phase !== 'recording'
  const status = recorderStatus(phase, secondsLeft)
  const mark = shownGrade(outcome, source)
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
          <TypedField
            label={lang.label}
            bcp47={lang.bcp47}
            value={typed}
            disabled={busy}
            onChange={(text) => {
              setFromBank(false)
              setTyped(text)
            }}
            onSubmit={submitTyped}
          />
        ) : (
          <TranscriptSlot
            lang={lang.bcp47}
            label={outcome ? SOURCE_LABEL[source] : undefined}
            text={phase === 'recording' || phase === 'finishing' ? partial : (outcome?.heard ?? '')}
            placeholder={hint ? hintText : 'Your answer appears here.'}
          />
        )}
      </Recorder>

      <div className="grade-row" ref={gradeRow}>
        <GradeIcon grade={mark} />
        <p className={`grade ${mark ? `grade-${mark}` : ''}`} aria-live="polite">
          {outcome ? gradeText(outcome.grade, source) : ''}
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
      {typing && (
        <AnswerBank
          lang={targetLang}
          translation={translation}
          seed={english}
          disabled={busy}
          typedAbove={holdsTyped(typed, fromBank)}
          onChange={(text) => {
            setFromBank(true)
            setTyped(text)
          }}
        />
      )}
      {outcome && (
        <Graded
          outcome={outcome}
          lang={targetLang}
          source={source}
          translation={translation}
          timings={timings}
          anonymous={anonymous}
          getTarget={getTarget}
          tracking={tracking}
          saved={saved}
          onBuildFrom={onBuildFrom}
        />
      )}
      {!outcome && <MeaningNote />}
    </div>
  )
}

/** What a check looks at, said before the first one; a result carries its own note. */
function MeaningNote() {
  return (
    <p className="muted small">
      We also check the meaning, so another correct way to say it counts.{' '}
      <a className="link foot-link" href="/about.html#how-checking-works">
        How checking works
      </a>
    </p>
  )
}

function Graded({
  outcome,
  lang,
  source,
  translation,
  timings,
  anonymous,
  getTarget,
  tracking,
  saved,
  onBuildFrom,
}: {
  outcome: SayItOutcome
  lang: LangCode
  source: AnswerSource
  translation: Translation
  timings: Timings | null | undefined
  anonymous: boolean
  getTarget: () => PhraseAudio
  tracking: LearnTracking
  saved: string
  onBuildFrom: ((chunk: number) => void) | undefined
}) {
  const { grade, check, match } = outcome
  const misses = useMemo(
    () => (source === 'voice' ? missedSounds(lang, translation, outcome.heard) : []),
    [source, lang, translation, outcome.heard],
  )
  const totalCount = match.words.filter((w) => w.matched !== null).length
  const heardCount = match.words.filter((w) => w.matched).length
  // The heading already states the meaning when the check agrees with it.
  const meaningRepeatsGrade = check !== null && VERDICT_GRADE[check.verdict] === grade
  return (
    <div className="heard">
      <NotHeard
        key={outcome.heard}
        lang={lang}
        target={translation}
        timings={timings}
        anonymous={anonymous}
        words={match.words}
        misses={misses}
        getTarget={getTarget}
        tracking={tracking}
        tracked={saved !== ''}
        onBuildFrom={onBuildFrom}
        verb={SOURCE_VERB[source]}
        accepted={grade === 'correct'}
        onDrillEnd={() => {}}
      >
        <CheckNote
          source={source}
          count={`${heardCount} of ${totalCount} words ${SOURCE_VERB[source]}.`}
        />
      </NotHeard>
      {(check || !meaningRepeatsGrade) && (
        <dl className="kv">
          {!meaningRepeatsGrade && (
            <>
              <dt>Meaning</dt>
              <dd>{check ? MEANING_TEXT[check.verdict] : 'not checked'}</dd>
            </>
          )}
          {check && (
            <>
              <dt>{source === 'voice' ? 'Meaning we heard' : 'Meaning we read'}</dt>
              <dd lang="en">{check.back_translation}</dd>
            </>
          )}
        </dl>
      )}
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
      <p className="muted small saved-note">{saved}</p>
    </div>
  )
}

/** The mark beside the grade. Pieces that hold every word show the tick, though they grade close. */
const shownGrade = (outcome: SayItOutcome | null, source: AnswerSource): SayItGrade | undefined =>
  source === 'bank' && outcome?.match.words.every((w) => w.matched !== false)
    ? 'correct'
    : outcome?.grade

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

/** The box already holds text the learner typed, not text built from the tiles. */
const holdsTyped = (typed: string, fromBank: boolean): boolean => !fromBank && typed.trim() !== ''

/** The word bank for a typed answer: the phrase's chunks and two that are not in it. */
function AnswerBank({
  lang,
  translation,
  seed,
  disabled,
  typedAbove,
  onChange,
}: {
  lang: LangCode
  translation: Translation
  seed: string
  disabled: boolean
  /** The box above already holds typed text, so the empty tray must not ask for pieces. */
  typedAbove: boolean
  onChange: (text: string) => void
}) {
  const { script } = usePrefs()
  const l = LANGUAGES[lang]
  const tokens = useMemo(
    () => chunkBank(lang, translation.gloss, seed),
    [lang, translation.gloss, seed],
  )
  return (
    <WordBank
      tokens={tokens}
      script={script}
      hasReadings={l.hasReadings}
      lang={l.bcp47}
      glue={lang === 'ja' ? '' : ' '}
      label="Build your answer from pieces"
      disabled={disabled}
      emptyText={
        typedAbove
          ? 'You typed your answer above. Tapping a piece replaces it.'
          : 'Tap the pieces in order. They fill the box above.'
      }
      onChange={onChange}
    />
  )
}

function TypedField({
  label,
  bcp47,
  value,
  disabled,
  onChange,
  onSubmit,
}: {
  label: string
  bcp47: string
  value: string
  disabled: boolean
  onChange: (text: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="slot-row">
      <TranscriptSlot text="" placeholder="">
        <textarea
          aria-label={`Type your answer in ${label}`}
          lang={bcp47}
          value={value}
          maxLength={MAX_ENGLISH_CHARS}
          placeholder={`Type it in ${label}`}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              onSubmit()
            }
          }}
        />
      </TranscriptSlot>
      <button
        className="btn tone tone-check"
        disabled={disabled || !value.trim()}
        onClick={onSubmit}
      >
        Check
      </button>
    </div>
  )
}
