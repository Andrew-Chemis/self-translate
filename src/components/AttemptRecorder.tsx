import { useEffect, useRef, useState } from 'react'
import { MAX_RECORD_SECONDS } from '../../shared/languages.ts'
import type { PhraseAudio } from '../lib/audio.ts'

type State = 'idle' | 'recording' | 'recorded'

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
}

function describeMicError(err: unknown): string {
  const name = (err as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access was denied. Allow it in your browser settings and try again.'
  }
  if (name === 'NotFoundError') return 'No microphone was found on this device.'
  return 'The microphone could not be started.'
}

export function AttemptRecorder({
  getTarget,
  getRate = () => 1,
  onCompare,
}: {
  getTarget: () => PhraseAudio
  /** The playback rate of the current speed mode, read when the target plays. */
  getRate?: () => number
  /** Called when the target and the attempt play back to back. */
  onCompare?: () => void
}) {
  const [state, setState] = useState<State>('idle')
  const [error, setError] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const attemptRef = useRef<HTMLAudioElement | null>(null)

  useEffect(
    () => () => {
      clearTimeout(timerRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  const stop = () => {
    clearTimeout(timerRef.current)
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const start = async () => {
    setError('')
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot record your attempt.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mimeType = pickMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/mp4' })
        setUrl((old) => {
          if (old) URL.revokeObjectURL(old)
          return URL.createObjectURL(blob)
        })
        setState('recorded')
      }
      recorderRef.current = recorder
      recorder.start()
      setState('recording')
      timerRef.current = setTimeout(stop, MAX_RECORD_SECONDS * 1000)
    } catch (err) {
      setError(describeMicError(err))
      setState('idle')
    }
  }

  const playAttempt = () => {
    if (!url) return
    const el = (attemptRef.current ??= new Audio())
    el.src = url
    void el.play().catch(() => setError('Your browser blocked playback. Tap play again.'))
  }

  // Both elements are created and unlocked here, in the tap, before anything is awaited.
  const compare = () => {
    if (!url) return
    const target = getTarget()
    target.unlock()
    onCompare?.()
    const el = (attemptRef.current ??= new Audio())
    el.src = url
    el.muted = true
    const unlocking = el.play().catch(() => {})
    void (async () => {
      await unlocking
      el.pause()
      el.muted = false
      try {
        await target.play(getRate(), () => {
          el.currentTime = 0
          void el.play().catch(() => {})
        })
      } catch {
        setError('Your browser blocked playback. Tap play again.')
      }
    })()
  }

  return (
    <div className="attempt">
      <h3>Your turn</h3>
      <p className="muted small">Repeat it out loud, then listen back next to the target.</p>
      <div className="row">
        {state !== 'recording' ? (
          <button className="btn" onClick={() => void start()}>
            {state === 'recorded' ? 'Record again' : 'Record yourself'}
          </button>
        ) : (
          <button className="btn danger" onClick={stop}>
            Stop
          </button>
        )}
        {state === 'recorded' && (
          <>
            <button className="btn" onClick={playAttempt}>
              Play yours
            </button>
            <button className="btn" onClick={compare}>
              Target then yours
            </button>
          </>
        )}
      </div>
      <p className="muted small" aria-live="polite">
        {state === 'recording' ? `Recording, up to ${MAX_RECORD_SECONDS} seconds` : ''}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}
