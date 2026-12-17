import { useCallback, useEffect, useRef, useState } from 'react'
import {
  LANGUAGES,
  MAX_ENGLISH_CHARS,
  MAX_RECORD_SECONDS,
  type LangCode,
} from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { ApiRequestError, createPhrase, getTranscribeUrl, retryAudio } from '../lib/api.ts'
import {
  NO_SPEECH_MESSAGE,
  markPracticed,
  resultTranslation,
  setPracticeAgain,
  transcriptOutcome,
} from '../lib/phrases.ts'
import {
  SAME_TEXT_HINT,
  canTranslate,
  isRepeat,
  type LastTranslation,
} from '../lib/translateGate.ts'
import { RecorderError, TranscribeRecorder } from '../lib/recorder.ts'
import { PhraseSession } from './PhraseSession.tsx'
import { Notice } from './Notice.tsx'
import { Recorder } from './Recorder.tsx'
import { Skeleton } from './Skeleton.tsx'
import { SignUpPrompt } from './SignUpPrompt.tsx'

type Phase = 'idle' | 'connecting' | 'recording' | 'finishing' | 'working'

function messageFor(err: unknown): string {
  if (err instanceof ApiRequestError || err instanceof RecorderError) return err.message
  return err instanceof Error && err.message
    ? err.message
    : 'Something went wrong. Please try again.'
}

function codeOf(err: unknown): string {
  return err instanceof ApiRequestError ? err.code : ''
}

function SavedControls({ id }: { id: string }) {
  const [again, setAgain] = useState(false)
  const [practiced, setPracticed] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="row saved">
      <label className="check">
        <input
          type="checkbox"
          checked={again}
          onChange={(e) => {
            const value = e.target.checked
            setAgain(value)
            setPracticeAgain(id, value).catch((err: unknown) => {
              setAgain(!value)
              setError(messageFor(err))
            })
          }}
        />
        Practice again
      </label>
      <button
        className="btn small"
        disabled={practiced}
        onClick={() => {
          markPracticed(id)
            .then(() => setPracticed(true))
            .catch((err: unknown) => setError(messageFor(err)))
        }}
      >
        {practiced ? 'Marked as practiced' : 'Mark practiced'}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}

export function PracticePanel({
  targetLang,
  anonymous,
  onSignUp,
  title,
  backLabel,
}: {
  targetLang: LangCode
  anonymous: boolean
  onSignUp?: () => void
  title?: string
  /** With a label, a finished translation replaces the composer and this button brings it back. */
  backLabel?: string
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')
  const [transcriptTick, setTranscriptTick] = useState(0)
  // The finished transcript, announced once; partial text is not read out as it changes.
  const [announce, setAnnounce] = useState('')
  const translateButton = useRef<HTMLButtonElement | null>(null)
  const [result, setResult] = useState<PhraseResult | null>(null)
  // Set when a translation succeeds; Translate stays off until the text changes.
  const [last, setLast] = useState<LastTranslation | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS)
  const recorder = useRef<TranscribeRecorder | null>(null)

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [phase])

  // A finished recording hands focus to Translate, so the next tap is the one that matters.
  useEffect(() => {
    if (transcriptTick > 0) translateButton.current?.focus()
  }, [transcriptTick])

  const submit = useCallback(
    async (english: string) => {
      const trimmed = english.trim()
      if (!trimmed) {
        setPhase('idle')
        setError(NO_SPEECH_MESSAGE)
        return
      }
      setPhase('working')
      setError('')
      setErrorCode('')
      setResult(null)
      setRetryError('')
      try {
        setResult(await createPhrase(trimmed, targetLang, { anonymous }))
        setLast({ text: trimmed, lang: targetLang })
      } catch (err) {
        setError(messageFor(err))
        setErrorCode(codeOf(err))
      }
      setPhase('idle')
    },
    [targetLang, anonymous],
  )

  const retry = async () => {
    if (!result) return
    setRetrying(true)
    setRetryError('')
    try {
      setResult(await retryAudio(result, { anonymous }))
    } catch (err) {
      setRetryError(messageFor(err))
    }
    setRetrying(false)
  }

  const startRecording = () => {
    setError('')
    setErrorCode('')
    setResult(null)
    setText('')
    setAnnounce('')
    setPhase('connecting')
    // TranscribeRecorder.start runs its audio setup synchronously up to the first await,
    // so this call must stay directly inside the click handler.
    TranscribeRecorder.start({
      fetchUrl: () => getTranscribeUrl(anonymous),
      onPartial: setText,
      maxSeconds: MAX_RECORD_SECONDS,
      onAutoStop: () => setPhase('finishing'),
    })
      .then((rec) => {
        recorder.current = rec
        setSecondsLeft(MAX_RECORD_SECONDS)
        setPhase('recording')
        return rec.done
      })
      .then((finalText) => {
        // Stop at the transcript: the user fixes it, then taps Translate.
        recorder.current = null
        const outcome = transcriptOutcome(finalText)
        setText(outcome.text)
        setAnnounce(outcome.text ? `Transcript: ${outcome.text}` : '')
        setError(outcome.error)
        setPhase('idle')
        if (outcome.text) setTranscriptTick((n) => n + 1)
      })
      .catch((err: unknown) => {
        recorder.current = null
        setPhase('idle')
        setError(messageFor(err))
        setErrorCode(codeOf(err))
      })
  }

  const stopRecording = () => {
    setPhase('finishing')
    void recorder.current?.stop()
  }

  const busy = phase !== 'idle'
  const label =
    phase === 'connecting'
      ? 'Connecting'
      : phase === 'recording'
        ? 'Stop'
        : phase === 'finishing'
          ? 'Finishing'
          : phase === 'working'
            ? 'Translating'
            : 'Speak'

  const collapsed = backLabel !== undefined && result !== null && !busy

  const composer = (
    <section className="card practice">
      {title && <h2>{title}</h2>}
      <Recorder
        recording={phase === 'recording'}
        disabled={phase !== 'idle' && phase !== 'recording'}
        onClick={phase === 'recording' ? stopRecording : startRecording}
        ariaLabel={
          phase === 'recording'
            ? 'Stop recording'
            : phase === 'idle'
              ? `Speak: record a sentence to translate into ${LANGUAGES[targetLang].label}`
              : undefined
        }
        label={label}
        status={
          phase === 'recording'
            ? `Listening · ${secondsLeft}s left`
            : phase === 'idle'
              ? `Up to ${MAX_RECORD_SECONDS} seconds, or type below.`
              : ''
        }
      >
        <label className="field">
          <span>English</span>
          <textarea
            className="slot-field"
            value={text}
            rows={2}
            maxLength={MAX_ENGLISH_CHARS}
            readOnly={phase === 'recording' || phase === 'finishing'}
            placeholder="Your words appear here as you speak, or type a sentence"
            onChange={(e) => setText(e.target.value)}
          />
          <span className="sr-only" role="status" aria-live="polite">
            {announce}
          </span>
          <span className="muted small counter" aria-live="off">
            {text.length} / {MAX_ENGLISH_CHARS}
          </span>
        </label>
      </Recorder>
      <button
        ref={translateButton}
        className="btn primary wide"
        disabled={!canTranslate(text, targetLang, last, busy)}
        onClick={() => void submit(text)}
      >
        {phase === 'working' ? 'Translating' : `Translate to ${LANGUAGES[targetLang].label}`}
      </button>
      {!busy && isRepeat(text, targetLang, last) && (
        <p className="muted small" role="status">
          {SAME_TEXT_HINT}
        </p>
      )}
      {error && (
        <Notice kind="error" onRetry={text.trim() && !busy ? () => void submit(text) : undefined}>
          {error}
        </Notice>
      )}
      {anonymous && errorCode === 'cap_anonymous' && onSignUp && (
        <SignUpPrompt onSignUp={onSignUp} />
      )}
    </section>
  )

  return (
    <div>
      {collapsed ? (
        <p>
          <button className="btn small" onClick={() => setResult(null)}>
            {`< ${backLabel}`}
          </button>
        </p>
      ) : (
        composer
      )}
      {phase === 'working' && <Skeleton lines={4} reserve="22rem" />}

      {result && (
        <>
          {result.warning && !result.audio_failed && (
            <p role="status" className="notice">
              {result.warning}
            </p>
          )}
          <PhraseSession
            key={result.audio_mp3 || 'no-audio'}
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
            focusOnMount
            anonymous={anonymous}
            practiceId={result.saved && result.id ? result.id : undefined}
            footer={result.saved && result.id ? <SavedControls id={result.id} /> : null}
          />
        </>
      )}
    </div>
  )
}
