import { useEffect, useMemo, useRef, useState } from 'react'
import { firstChunkHint, reviewGradeFor, type SayItGrade } from '../../shared/grade.ts'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { missedSounds } from '../../shared/sounds.ts'
import type { Timings, Translation } from '../../shared/types.ts'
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
import { scrollToView } from '../lib/scroll.ts'
import { useWide } from '../lib/useWide.ts'
import { CheckNote } from './CheckNote.tsx'
import { NotHeard } from './NotHeard.tsx'
import { WordBank } from './WordBank.tsx'
import { Notice } from './Notice.tsx'
import { CheckIcon, CrossIcon, NearIcon } from './Icons.tsx'
import { Recorder, TranscriptSlot } from './Recorder.tsx'
import { WordMarks } from './WordMarks.tsx'

const LABEL = { ...PHASE_LABEL, working: 'Checking' }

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
  const accepted = result.check?.verdict === 'correct'
  const missed = !accepted && result.match.words.some((w) => w.matched === false)
  return tracking.trackFull(result.heard, result.match.percent, {
    typed: from !== 'voice',
    assembled: from === 'bank',
    missed,
    accepted,
  })
}

const recorderLabel = (phase: TranscribePhase, graded: boolean): string =>
  LABEL[phase] ?? (graded ? 'Try again' : 'Record')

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
  onNext,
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
  /** Leaves for a new sentence, offered once this one is right. */
  onNext?: (() => void) | undefined
  onGraded?: ((grade: SayItGrade) => void) | undefined
  /** Stops the app's own audio, so the microphone does not hear it. */
  onRecord?: (() => void) | undefined
}) {
  const lang = LANGUAGES[targetLang]
  const { script } = usePrefs()
  const wide = useWide()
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

  const clearResult = () => {
    setOutcome(null)
    setNotice('')
    setSaved('')
  }
  const tryAgain = () => {
    clearResult()
    setTyped('')
    setFromBank(false)
    answer.current?.focus()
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
  const answer = useRef<HTMLTextAreaElement | null>(null)
  const gradeRow = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!outcome) return
    scrollToView(gradeRow.current, 'start')
  }, [outcome])

  const busy = phase !== 'idle' && phase !== 'recording'
  const status = recorderStatus(phase, secondsLeft)
  const mark = shownGrade(outcome, source)
  const hintText = `Starts with: ${firstChunkHint(targetLang, translation.natural, translation.gloss, script)}`

  const actions = (
    <Actions
      typing={typing}
      disabled={busy || phase === 'recording'}
      onToggle={() => setTyping((t) => !t)}
      onSeeAnswer={mark === 'correct' ? undefined : onSeeAnswer}
    />
  )

  return (
    <div className="sayit">
      <div className="sayit-ask">
        <p className="sayit-instruction">Say it in {lang.label}.</p>
        <Recorder
          recording={phase === 'recording'}
          disabled={busy}
          onClick={phase === 'recording' ? stop : start}
          ariaLabel={
            phase === 'recording' ? 'Stop recording' : `Record your answer in ${lang.label}`
          }
          label={recorderLabel(phase, outcome !== null)}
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
              ref={answer}
              label={lang.label}
              bcp47={lang.bcp47}
              value={typed}
              disabled={busy}
              onChange={(text) => {
                setFromBank(false)
                setTyped(text)
                clearResult()
              }}
              onSubmit={outcome ? tryAgain : submitTyped}
              graded={outcome !== null}
              placeholder={hint ? hintText : `Type it in ${lang.label}`}
            />
          ) : (
            <SpokenAnswer
              bcp47={lang.bcp47}
              live={phase === 'recording' || phase === 'finishing' ? partial : null}
              outcome={outcome}
              source={source}
              placeholder={hint ? hintText : 'Your answer appears here.'}
            />
          )}
        </Recorder>
        {wide && actions}
      </div>

      <div className="sayit-result">
        <GradeRow ref={gradeRow} mark={mark} outcome={outcome} source={source} />

        {mark === 'correct' && onNext && (
          <button className="btn primary wide next-sentence" onClick={onNext}>
            Say another sentence
          </button>
        )}

        {!wide && actions}

        {error && <Notice kind="error">{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        {typing && !outcome && (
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
    </div>
  )
}

/** One place per width, so the reading order is the order on the screen. */
function Actions({
  typing,
  disabled,
  onToggle,
  onSeeAnswer,
}: {
  typing: boolean
  disabled: boolean
  onToggle: () => void
  onSeeAnswer: (() => void) | undefined
}) {
  return (
    <div className="row sayit-actions">
      <button className="btn small" disabled={disabled} onClick={onToggle}>
        {typing ? 'Say it aloud' : 'Type it instead'}
      </button>
      {onSeeAnswer && (
        <button className="btn small" onClick={onSeeAnswer}>
          See the answer
        </button>
      )}
    </div>
  )
}

function SpokenAnswer({
  bcp47,
  live,
  outcome,
  source,
  placeholder,
}: {
  bcp47: string
  /** The words so far, while the microphone is in use. */
  live: string | null
  outcome: SayItOutcome | null
  source: AnswerSource
  placeholder: string
}) {
  return (
    <TranscriptSlot
      lang={bcp47}
      label={outcome ? SOURCE_LABEL[source] : undefined}
      text={live ?? outcome?.heard ?? ''}
      placeholder={placeholder}
    />
  )
}

function GradeRow({
  ref,
  mark,
  outcome,
  source,
}: {
  ref: React.Ref<HTMLDivElement>
  mark: SayItGrade | undefined
  outcome: SayItOutcome | null
  source: AnswerSource
}) {
  return (
    <div className="grade-row" ref={ref}>
      <GradeIcon grade={mark} />
      <p className={`grade ${mark ? `grade-${mark}` : ''}`} aria-live="polite">
        {outcome
          ? gradeText(outcome.grade, source, outcome.check !== null, outcome.match.percent)
          : ''}
      </p>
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
  const right = grade === 'correct'
  // Every word matched, so a check that disagrees is wrong and stays unsaid.
  const shownCheck = check && !(match.percent === 100 && check.verdict !== 'correct') ? check : null
  return (
    <div className="heard">
      {shownCheck?.note && <p className="check-tip">{shownCheck.note}</p>}
      {shownCheck && (
        <dl className="kv">
          <dt>{source === 'voice' ? 'Meaning we heard' : 'Meaning we read'}</dt>
          <dd lang="en">{shownCheck.back_translation}</dd>
        </dl>
      )}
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
        accepted={check?.verdict === 'correct'}
      />
      <WordMarks words={match.words} lang={LANGUAGES[lang].bcp47} showMisses={!right} />
      <CheckNote
        source={source}
        {...(right
          ? {}
          : { count: `${heardCount} of ${totalCount} words ${SOURCE_VERB[source]}.` })}
      />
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
  const l = LANGUAGES[lang]
  const tokens = useMemo(
    () => chunkBank(lang, translation.gloss, seed),
    [lang, translation.gloss, seed],
  )
  return (
    <WordBank
      tokens={tokens}
      lang={l.bcp47}
      glue={lang === 'ja' ? '' : ' '}
      label="Build your answer from pieces"
      disabled={disabled}
      emptyText={
        typedAbove
          ? 'You typed an answer. Tapping a piece replaces it.'
          : 'Tap the pieces in order. They fill the answer box.'
      }
      onChange={onChange}
    />
  )
}

function TypedField({
  ref,
  label,
  bcp47,
  value,
  disabled,
  graded,
  placeholder,
  onChange,
  onSubmit,
}: {
  ref: React.Ref<HTMLTextAreaElement>
  label: string
  bcp47: string
  value: string
  disabled: boolean
  graded: boolean
  placeholder: string
  onChange: (text: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="slot-row">
      <TranscriptSlot text="" placeholder="">
        <textarea
          ref={ref}
          readOnly={disabled}
          aria-label={`Type your answer in ${label}`}
          lang={bcp47}
          value={value}
          maxLength={MAX_ENGLISH_CHARS}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              // A second press must not wipe the result it brought.
              if (!graded) onSubmit()
            }
          }}
        />
      </TranscriptSlot>
      <button
        className={graded ? 'btn check-btn' : 'btn tone tone-check check-btn'}
        disabled={disabled || !value.trim()}
        onClick={onSubmit}
      >
        {graded ? 'Try again' : 'Check'}
      </button>
    </div>
  )
}
