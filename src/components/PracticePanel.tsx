import { useCallback, useEffect, useRef, useState } from 'react'
import {
  LANGUAGES,
  MAX_ENGLISH_CHARS,
  MAX_RECORD_SECONDS,
  type LangCode,
} from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { ApiRequestError, createPhrase, getTranscribeUrl } from '../lib/api.ts'
import { markPracticed, resultTranslation, setPracticeAgain } from '../lib/phrases.ts'
import { RecorderError, TranscribeRecorder } from '../lib/recorder.ts'
import { PhraseSession } from './PhraseSession.tsx'

type Phase = 'idle' | 'connecting' | 'recording' | 'finishing' | 'working'

function messageFor(err: unknown): string {
  if (err instanceof ApiRequestError || err instanceof RecorderError) return err.message
  return err instanceof Error && err.message
    ? err.message
    : 'Something went wrong. Please try again.'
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
}: {
  targetLang: LangCode
  anonymous: boolean
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<PhraseResult | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS)
  const recorder = useRef<TranscribeRecorder | null>(null)

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [phase])

  const submit = useCallback(
    async (english: string) => {
      const trimmed = english.trim()
      if (!trimmed) {
        setPhase('idle')
        setError(
          "We didn't catch anything. Try again closer to the microphone, or type the sentence.",
        )
        return
      }
      setPhase('working')
      setError('')
      setResult(null)
      try {
        setResult(await createPhrase(trimmed, targetLang, { anonymous }))
      } catch (err) {
        setError(messageFor(err))
      }
      setPhase('idle')
    },
    [targetLang, anonymous],
  )

  const startRecording = () => {
    setError('')
    setResult(null)
    setText('')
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
        recorder.current = null
        setText(finalText)
        return submit(finalText)
      })
      .catch((err: unknown) => {
        recorder.current = null
        setPhase('idle')
        setError(messageFor(err))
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

  return (
    <div className="practice">
      <div className="center">
        <button
          className={phase === 'recording' ? 'record active' : 'record'}
          onClick={phase === 'recording' ? stopRecording : startRecording}
          disabled={phase !== 'idle' && phase !== 'recording'}
          aria-label={
            phase === 'recording'
              ? 'Stop recording'
              : `Record a sentence to translate into ${LANGUAGES[targetLang].label}`
          }
        >
          {label}
        </button>
        <p className="muted small" aria-live="polite">
          {phase === 'recording'
            ? `Listening, ${secondsLeft}s left`
            : phase === 'idle'
              ? `Say one or two English sentences, under ${MAX_RECORD_SECONDS} seconds.`
              : ''}
        </p>
      </div>

      <label className="field">
        <span>English</span>
        <textarea
          value={text}
          rows={2}
          maxLength={MAX_ENGLISH_CHARS}
          readOnly={phase === 'recording' || phase === 'finishing'}
          placeholder="Your words appear here as you speak, or type a sentence"
          onChange={(e) => setText(e.target.value)}
          aria-live="polite"
        />
      </label>
      <button
        className="btn primary wide"
        disabled={busy || !text.trim()}
        onClick={() => void submit(text)}
      >
        {phase === 'working' ? 'Translating' : `Translate to ${LANGUAGES[targetLang].label}`}
      </button>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {result && (
        <>
          {result.warning && (
            <p role="status" className="notice">
              {result.warning}
            </p>
          )}
          <PhraseSession
            key={result.audio_mp3}
            english={result.english}
            targetLang={result.target_lang}
            translation={resultTranslation(result)}
            getAudio={() => Promise.resolve(result.audio_mp3)}
            footer={result.saved && result.id ? <SavedControls id={result.id} /> : null}
          />
        </>
      )}
    </div>
  )
}
