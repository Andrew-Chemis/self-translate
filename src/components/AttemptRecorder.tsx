import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import { scoreMatch, wordPercent, type MatchResult, type MatchTarget } from '../../shared/match.ts'
import { getTranscribeUrl } from '../lib/api.ts'
import { audioErrorMessage, type PhraseAudio } from '../lib/audio.ts'
import { transcribeAttempt } from '../lib/checkAttempt.ts'
import { recordMatch } from '../lib/phrases.ts'
import { micError } from '../lib/recorder.ts'
import { Dock } from './Dock.tsx'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'
import { WordMarks } from './WordMarks.tsx'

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

const DEFAULT_RATE = () => 1

export function AttemptRecorder({
  getTarget,
  getRate = DEFAULT_RATE,
  onCompare,
  check,
  dock = true,
}: {
  getTarget: () => PhraseAudio
  /** The playback rate of the current speed mode, read when the target plays. */
  getRate?: () => number
  /** Called when the target and the attempt play back to back. */
  onCompare?: () => void
  /** Docks the buttons above the tab bar on phones; off where another bar holds that place. */
  dock?: boolean
  /** Enables the optional "Heard as" step for this phrase. */
  check?: {
    lang: LangCode
    target: MatchTarget
    anonymous: boolean
    /** A saved phrase's id; its best match is stored. Anonymous users store nothing. */
    savedId?: string | undefined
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
      setError(micError(err).message)
      setState('idle')
    }
  }

  const checkAttempt = async () => {
    const blob = blobRef.current
    if (!blob || !check) return
    setHeard({ status: 'checking' })
    try {
      const text = await transcribeAttempt(blob, () =>
        getTranscribeUrl({ anonymous: check.anonymous, language: LANGUAGES[check.lang].bcp47 }),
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
      } catch (err) {
        setError(audioErrorMessage(err))
      }
    })()
  }

  return (
    <div className="attempt">
      <h2>Your turn</h2>
      <p className="muted small">Repeat it out loud, then listen back next to the target.</p>
      <Dock label="Record yourself" docked={dock}>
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
              <button className="btn" onClick={compare}>
                Compare
              </button>
              {check && (
                <button
                  className="btn"
                  disabled={heard.status === 'checking'}
                  onClick={() => void checkAttempt()}
                >
                  {heard.status === 'checking' ? 'Checking' : 'Check'}
                </button>
              )}
            </>
          )}
        </div>
        <StatusLine>
          {state === 'recording' ? `Recording · up to ${MAX_RECORD_SECONDS} seconds` : ''}
        </StatusLine>
      </Dock>
      {error && <Notice kind="error">{error}</Notice>}
      <div aria-live="polite">
        {heard.status === 'failed' && (
          <Notice kind="error" onRetry={() => void checkAttempt()} retryLabel="Check again">
            The check did not go through. Your recording is still here.
          </Notice>
        )}
        {heard.status === 'done' && (
          <HeardAs
            heard={heard.heard}
            match={heard.match}
            lang={LANGUAGES[check?.lang ?? 'ja'].bcp47}
          />
        )}
      </div>
    </div>
  )
}

function HeardAs({ heard, match, lang }: { heard: string; match: MatchResult; lang: string }) {
  return (
    <div className="heard">
      <p>
        Heard as: <strong lang={lang}>{heard || 'nothing'}</strong>
      </p>
      <p>
        Words recognised: <strong>{wordPercent(match.words)}%</strong>
      </p>
      <WordMarks words={match.words} lang={lang} showMisses />
      <p className="muted small">
        This is what the speech engine understood, not a pronunciation grade. A match can be lower
        when it writes a word differently from the target.
      </p>
    </div>
  )
}
