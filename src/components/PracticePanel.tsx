import { useCallback, useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { createPhrase, retryAudio } from '../lib/api.ts'
import {
  replaceResult,
  resultFor,
  sentenceToTranslate,
  withResult,
  type Translated,
} from '../lib/langResults.ts'
import { NO_SPEECH_MESSAGE, resultTranslation, transcriptOutcome } from '../lib/phrases.ts'
import {
  SAME_TEXT_HINT,
  canTranslate,
  isRepeat,
  type LastTranslation,
} from '../lib/translateGate.ts'
import { errorCodeOf, errorMessage, speechErrorMessage } from '../lib/errors.ts'
import { ownPhraseKey } from '../lib/learnKey.ts'
import { useAlive } from '../lib/useAlive.ts'
import { useWide } from '../lib/useWide.ts'
import { useLatest } from '../lib/useLatest.ts'
import { PHASE_LABEL, useTranscribe, type TranscribePhase } from '../lib/useTranscribe.ts'
import { FailureNotice, type Failure } from './FailureNotice.tsx'
import { SENTENCE_FIELD_ID } from './Landing.tsx'
import { LazyPhraseSession } from './LazyPhraseSession.tsx'
import { PracticeControls } from './PracticeControls.tsx'
import { Notice } from './Notice.tsx'
import { Recorder } from './Recorder.tsx'
import { Skeleton } from './Skeleton.tsx'

/** The sentence on Speak: the app holds it, so it outlives a visit to another tab. */
export interface Draft {
  text: string
  translated: Translated | null
}

/** What a visitor typed into the prerendered page before the app loaded and replaced it. */
function typedEarly(): { text: string; focused: boolean } {
  const early =
    typeof document === 'undefined'
      ? null
      : document.querySelector<HTMLTextAreaElement>(`.prerender #${SENTENCE_FIELD_ID}`)
  return { text: early?.value ?? '', focused: early !== null && document.activeElement === early }
}

const LABEL = { ...PHASE_LABEL, working: 'Translating' }

function SavedControls({ id }: { id: string }) {
  const [again, setAgain] = useState(false)
  const [practiced, setPracticed] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="row saved">
      <PracticeControls
        id={id}
        again={again}
        practiced={practiced}
        onAgain={setAgain}
        onPracticed={() => setPracticed(true)}
        onError={setError}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}

/** The saved or fresh phrase, with the one retry for a failed audio call. */
export function ResultView({
  result,
  anonymous,
  onResult,
  onBack,
  onNext,
  focus = true,
}: {
  result: PhraseResult
  anonymous: boolean
  onResult: (next: PhraseResult) => void
  onBack?: (() => void) | undefined
  /** Leaves for a new sentence once this one is right; `onBack` where absent. */
  onNext?: (() => void) | undefined
  /** Scroll to the card and focus its sentence when it appears. */
  focus?: boolean
}) {
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState('')

  const retry = async () => {
    setRetrying(true)
    setRetryError('')
    try {
      onResult(await retryAudio(result, { anonymous }))
    } catch (err) {
      setRetryError(errorMessage(err))
    }
    setRetrying(false)
  }

  return (
    <>
      {result.warning && !result.audio_failed && <Notice>{result.warning}</Notice>}
      <LazyPhraseSession
        key={`${result.target_lang}:${result.audio_mp3 || 'no-audio'}`}
        english={result.english}
        targetLang={result.target_lang}
        translation={resultTranslation(result)}
        timings={result.timings}
        audioFailed={
          result.audio_failed
            ? { busy: retrying, onRetry: () => void retry(), error: retryError }
            : undefined
        }
        getAudio={() => Promise.resolve(result.audio_mp3)}
        focusOnMount={focus}
        {...(onBack ? { onBack } : {})}
        {...(onNext ? { onNext } : {})}
        learnKey={anonymous ? ownPhraseKey(result.natural) : undefined}
        anonymous={anonymous}
        practiceId={result.saved && result.id ? result.id : undefined}
        footer={result.saved && result.id ? <SavedControls id={result.id} /> : null}
      />
    </>
  )
}

/** A cap is not cleared by trying again, so only other failures offer it. */
const retryable = (code: string, text: string, busy: boolean): boolean =>
  Boolean(text.trim()) && !busy && !code.startsWith('cap_')

function recordAriaLabel(phase: TranscribePhase, targetLang: LangCode): string | undefined {
  if (phase === 'recording') return 'Stop recording'
  if (phase !== 'idle') return undefined
  return `Speak: record a sentence to translate into ${LANGUAGES[targetLang].label}`
}

const micInUse = (phase: TranscribePhase): boolean => phase !== 'idle' && phase !== 'working'

export function recordStatus(
  phase: TranscribePhase,
  secondsLeft: number,
  idle: React.ReactNode,
): React.ReactNode {
  if (phase === 'recording') return `Listening · ${secondsLeft}s left`
  return phase === 'idle' ? idle : ''
}

/** The typed sentence, which also shows the transcript as it arrives. */
function SentenceField({
  ref,
  text,
  readOnly,
  announce,
  onLanding,
  onChange,
  onSubmit,
}: {
  ref: React.Ref<HTMLTextAreaElement>
  text: string
  readOnly: boolean
  announce: string
  onLanding: boolean
  onChange: (text: string) => void
  onSubmit: () => void
}) {
  return (
    <label className="field">
      <span>{onLanding ? 'What did you say today?' : 'English'}</span>
      <textarea
        ref={ref}
        id={SENTENCE_FIELD_ID}
        className="slot-field"
        value={text}
        rows={2}
        maxLength={MAX_ENGLISH_CHARS}
        readOnly={readOnly}
        placeholder={
          onLanding
            ? 'Sorry I’m late, the bus didn’t come.'
            : 'Your words appear here as you speak, or type a sentence'
        }
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          onSubmit()
        }}
      />
      <output className="sr-only" aria-live="polite">
        {announce}
      </output>
      <span className="muted small counter" aria-live="off">
        {text.length} / {MAX_ENGLISH_CHARS}
      </span>
    </label>
  )
}

/** The sentence and its results, written back to the app so they outlive this screen. */
function useDraft(draftRef: React.RefObject<Draft>, targetLang: LangCode) {
  const [early] = useState(typedEarly)
  // oxlint-disable-next-line react/refs -- read once, as the first state
  const [held] = useState(() => draftRef.current)
  const [text, setText] = useState(early.text || held.text)
  // One sentence's results, a language each, so switching back needs no new call.
  const [translated, setTranslated] = useState(held.translated)
  useEffect(() => {
    draftRef.current = { text, translated }
  }, [draftRef, text, translated])
  const result = resultFor(translated, targetLang)
  // Translate stays off until the text changes or the language has no result yet.
  const last: LastTranslation | null = result
    ? { text: translated?.text ?? '', lang: targetLang }
    : null
  return { early, text, setText, translated, setTranslated, result, last }
}

/** On the landing page it is never greyed out: with nothing typed, a tap leads to the field. */
function TranslateButton({
  ref,
  phase,
  targetLang,
  disabled,
  onLanding,
  onClick,
}: {
  ref: React.Ref<HTMLButtonElement>
  phase: TranscribePhase
  targetLang: LangCode
  disabled: boolean
  onLanding: boolean
  onClick: () => void
}) {
  const working = phase === 'working'
  const name = `Translate to ${LANGUAGES[targetLang].label}`
  const label = onLanding ? 'Translate' : name
  return (
    <button
      ref={ref}
      className="btn primary wide translate"
      disabled={onLanding ? phase !== 'idle' : disabled}
      aria-label={onLanding && !working ? name : undefined}
      onClick={onClick}
    >
      {working ? 'Translating' : label}
    </button>
  )
}

export function PracticePanel({
  draftRef,
  targetLang,
  anonymous,
  onSignUp,
  intro,
  idleStatus,
  statusClass,
  below,
  onOpen,
  onRecord,
  onMicBusy,
  landing,
}: {
  /** Where the app holds the sentence across tabs. */
  draftRef: React.RefObject<Draft>
  targetLang: LangCode
  anonymous: boolean
  onSignUp?: () => void
  /** The heading and one line above the record button. */
  intro?: React.ReactNode
  /** The status line while nothing is recording; it is always mounted. */
  idleStatus: React.ReactNode
  statusClass?: string
  /** Under the composer, such as the samples; hidden while a translation is open. `capped` is true while the cap's own sign-up prompt shows. */
  below?: (state: { capped: boolean }) => React.ReactNode
  /** Told when a translation takes the composer's place, and when it gives it back. */
  onOpen?: (open: boolean) => void
  /** Told as a recording starts, so nothing else is playing into the microphone. */
  onRecord?: () => void
  /** Told when the microphone comes into use and when it is free again. */
  onMicBusy?: (busy: boolean) => void
  /** On the landing page: what stands beside the composer, which then asks for the sentence first. */
  landing?: React.ReactNode
}) {
  const onLanding = landing !== undefined
  const wide = useWide()
  const field = useRef<HTMLTextAreaElement | null>(null)
  const { early, text, setText, translated, setTranslated, result, last } = useDraft(
    draftRef,
    targetLang,
  )
  const {
    phase,
    setPhase,
    secondsLeft,
    start: record,
    stop: stopRecording,
  } = useTranscribe({ anonymous, forSentence: true })
  const [failure, setFailure] = useState<Failure | null>(null)
  const [transcriptTick, setTranscriptTick] = useState(0)
  // The finished transcript, announced once; partial text is not read out as it changes.
  const [announce, setAnnounce] = useState('')
  const translateButton = useRef<HTMLButtonElement | null>(null)
  const requestId = useRef(0)
  const alive = useAlive()
  const previousLang = useRef(targetLang)

  useEffect(() => {
    if (!early.focused) return
    field.current?.focus()
    field.current?.setSelectionRange(early.text.length, early.text.length)
  }, [early])

  // A finished recording hands focus to Translate, so the next tap is the one that matters.
  useEffect(() => {
    if (transcriptTick > 0) translateButton.current?.focus()
  }, [transcriptTick])

  // Focus goes to Speak, not the box, so a phone does not open its keyboard over it.
  const [startedOver, setStartedOver] = useState(0)
  const composerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (startedOver === 0) return
    window.scrollTo?.(0, 0)
    composerRef.current?.querySelector<HTMLElement>('.record')?.focus({ preventScroll: true })
  }, [startedOver])

  const submit = useCallback(
    async (english: string) => {
      const trimmed = english.trim()
      if (!trimmed) {
        setPhase('idle')
        setFailure({ message: NO_SPEECH_MESSAGE, code: '' })
        return
      }
      setPhase('working')
      setFailure(null)
      const id = ++requestId.current
      try {
        const created = await createPhrase(trimmed, targetLang, { anonymous })
        if (alive.current) {
          if (id === requestId.current) setTranslated((t) => withResult(t, trimmed, created))
        } else if (draftRef.current.text.trim() === trimmed) {
          // The learner is on another tab: the paid result waits for them there.
          const { text: kept, translated: before } = draftRef.current
          draftRef.current = { text: kept, translated: withResult(before, trimmed, created) }
        }
      } catch (err) {
        if (id === requestId.current) {
          setFailure({ message: errorMessage(err), code: errorCodeOf(err) })
        }
      }
      if (id === requestId.current) setPhase('idle')
    },
    [targetLang, anonymous, setPhase, setTranslated, alive, draftRef],
  )

  const latest = useLatest({ phase, text, translated, submit, setPhase })
  // Switching language translates the same unedited sentence; an edited one waits for Translate.
  /* oxlint-disable react/set-state-in-effect -- the prop change cancels the old request */
  useEffect(() => {
    if (previousLang.current === targetLang) return
    previousLang.current = targetLang
    requestId.current++
    setFailure(null)
    const now = latest.current
    if (now.phase === 'recording' || now.phase === 'finishing') return
    // A switch during the first translation asks again for the new language.
    const sentence =
      now.phase === 'working' ? now.text : sentenceToTranslate(now.text, targetLang, now.translated)
    if (sentence) void now.submit(sentence)
    else now.setPhase('idle')
  }, [targetLang, latest])
  /* oxlint-enable react/set-state-in-effect */

  const startRecording = () => {
    const before = text
    onRecord?.()
    setFailure(null)
    setTranslated(null)
    setText('')
    setAnnounce('')
    // The tap must reach record() synchronously: the recorder sets its audio up before awaiting.
    record({
      onPartial: setText,
      // Stop at the transcript: the user fixes it, then taps Translate.
      onFinal: (finalText) => {
        const outcome = transcriptOutcome(finalText)
        setText(outcome.text || before)
        setAnnounce(outcome.text ? `Transcript: ${outcome.text}` : '')
        setFailure(outcome.error ? { message: outcome.error, code: '' } : null)
        setPhase('idle')
        if (outcome.text) setTranscriptTick((n) => n + 1)
      },
      onError: (err) => {
        // Nothing was heard, so what was typed before the tap comes back.
        setText((now) => now || before)
        setFailure({
          message: speechErrorMessage(err, 'You can type your sentence instead.'),
          code: errorCodeOf(err),
        })
      },
    })
  }

  const busy = phase !== 'idle'
  const capped = anonymous && failure?.code === 'cap_anonymous'
  const label = LABEL[phase] ?? 'Speak'
  // The landing page stays in place while it waits; elsewhere a skeleton takes the samples' place.
  const waiting = phase === 'working' && !onLanding

  // A finished translation replaces the composer; the back chevron on its card brings it back.
  const collapsed = result !== null && !busy
  const composing = !onLanding && !collapsed

  useEffect(() => onOpen?.(collapsed), [collapsed, onOpen])
  const micBusy = micInUse(phase)
  useEffect(() => onMicBusy?.(micBusy), [micBusy, onMicBusy])

  const composer = (
    <section className="card practice" ref={composerRef}>
      {intro}
      <div className="composer">
        <Recorder
          fieldFirst={onLanding || wide}
          recording={phase === 'recording'}
          disabled={phase !== 'idle' && phase !== 'recording'}
          onClick={phase === 'recording' ? stopRecording : startRecording}
          ariaLabel={recordAriaLabel(phase, targetLang)}
          label={label}
          status={recordStatus(phase, secondsLeft, idleStatus)}
          statusClass={statusClass ?? 'center'}
        >
          <SentenceField
            ref={field}
            text={text}
            readOnly={phase === 'recording' || phase === 'finishing'}
            announce={announce}
            onLanding={onLanding}
            onChange={setText}
            onSubmit={() => {
              if (canTranslate(text, targetLang, last, busy)) void submit(text)
            }}
          />
        </Recorder>
        <TranslateButton
          ref={translateButton}
          phase={phase}
          targetLang={targetLang}
          disabled={!canTranslate(text, targetLang, last, busy)}
          onLanding={onLanding}
          onClick={() => (text.trim() ? void submit(text) : field.current?.focus())}
        />
        {!busy && isRepeat(text, targetLang, last) && (
          <output className="muted small">{SAME_TEXT_HINT}</output>
        )}
        <FailureNotice
          failure={failure}
          anonymous={anonymous}
          onSignUp={onSignUp}
          onRetry={retryable(failure?.code ?? '', text, busy) ? () => void submit(text) : undefined}
        />
      </div>
      {landing}
    </section>
  )

  return (
    <div className={composing ? 'compose' : undefined}>
      {collapsed ? null : composer}
      {collapsed || waiting ? null : below?.({ capped })}
      {waiting && <Skeleton lines={4} reserve="22rem" />}

      {result && (
        <ResultView
          result={result}
          anonymous={anonymous}
          onResult={(next) => setTranslated((t) => replaceResult(t, next))}
          onBack={() => setTranslated(null)}
          onNext={() => {
            setTranslated(null)
            setText('')
            setStartedOver((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
