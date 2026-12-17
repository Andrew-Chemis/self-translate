import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import { scoreMatch, type MatchResult, type MatchTarget } from '../../shared/match.ts'
import { getTranscribeUrl } from '../lib/api.ts'
import type { PhraseAudio } from '../lib/audio.ts'
import { transcribeAttempt } from '../lib/checkAttempt.ts'
import { recordMatch } from '../lib/phrases.ts'

type State = 'idle' | 'recording' | 'recorded'

type Check =
  | { status: 'none' }
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'done'; heard: string; match: MatchResult }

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
  check,
}: {
  getTarget: () => PhraseAudio
  /** The playback rate of the current speed mode, read when the target plays. */
  getRate?: () => number
  /** Called when the target and the attempt play back to back. */
  onCompare?: () => void
  /** Enables the optional "Heard as" step for this phrase. */
  check?: {
    lang: LangCode
    target: MatchTarget
    anonymous: boolean
    /** A saved phrase's id; its best match is stored. Anonymous users store nothing. */
    savedId?: string
  }
}) {
  const [state, setState] = useState<State>('idle')
  const [error, setError] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const blobRef = useRef<Blob | null>(null)
  const [heard, setHeard] = useState<Check>({ status: 'none' })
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
    setHeard({ status: 'none' })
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
        blobRef.current = blob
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

  const checkAttempt = async () => {
    const blob = blobRef.current
    if (!blob || !check) return
    setHeard({ status: 'checking' })
    try {
      const text = await transcribeAttempt(blob, () =>
        getTranscribeUrl(check.anonymous, LANGUAGES[check.lang].bcp47),
      )
      const match = scoreMatch(check.lang, check.target, text)
      setHeard({ status: 'done', heard: text.trim(), match })
      // Stored for signed-in users only; a failed save does not change what is shown.
      if (!check.anonymous && check.savedId) {
        void recordMatch(check.savedId, match.percent).catch(() => {})
      }
    } catch {
      setHeard({ status: 'failed' })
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
            {check && (
              <button
                className="btn"
                disabled={heard.status === 'checking'}
                onClick={() => void checkAttempt()}
              >
                {heard.status === 'checking' ? 'Checking' : 'Check what was heard'}
              </button>
            )}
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
      <div aria-live="polite">
        {heard.status === 'failed' && <p className="error">Couldn't check this time</p>}
        {heard.status === 'done' && <HeardAs heard={heard.heard} match={heard.match} />}
      </div>
    </div>
  )
}

function HeardAs({ heard, match }: { heard: string; match: MatchResult }) {
  return (
    <div className="heard">
      <p>
        Heard as: <strong lang="und">{heard || 'nothing'}</strong>
      </p>
      <p>
        Match: <strong>{match.percent}%</strong>
      </p>
      <p className="heard-words">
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
      <p className="muted small">
        This is what the speech engine understood, not a pronunciation grade. A match can be lower
        when it writes a word differently from the target.
      </p>
    </div>
  )
}
