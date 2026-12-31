import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import { audioErrorMessage, type PhraseAudio } from '../lib/audio.ts'
import { micError } from '../lib/recorder.ts'
import { useAlive } from '../lib/useAlive.ts'
import { ChevronRight, PlayGlyph, PlayingBars } from './Icons.tsx'
import { Dock } from './Dock.tsx'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'

const MIC_LINE: Record<string, string> = {
  mic_missing: 'No microphone found. Choose Say it to type.',
  mic_denied: 'Microphone blocked. Choose Say it to type.',
}

type State = 'idle' | 'recording' | 'recorded'

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
}

const DEFAULT_RATE = () => 1

/** Plays a media element from the start and resolves when it ends or is paused; rejects on an error. */
function playToEnd(el: HTMLAudioElement, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = (fail?: unknown) => {
      el.removeEventListener('ended', onEnd)
      el.removeEventListener('pause', onEnd)
      el.removeEventListener('error', onFail)
      if (fail === undefined) resolve()
      else reject(fail)
    }
    const onEnd = () => settle()
    const onFail = () => settle(new Error('The recording could not be played.'))
    el.addEventListener('ended', onEnd)
    el.addEventListener('pause', onEnd)
    el.addEventListener('error', onFail)
    el.src = src
    el.currentTime = 0
    el.play().catch((err: unknown) => settle(err))
  })
}

function statusText(s: {
  state: State
  starting: boolean
  comparing: 'off' | 'attempt' | 'target'
  buildCue: string
}): string {
  if (s.starting) return 'Starting the microphone'
  if (s.state === 'recording') return `Recording · up to ${MAX_RECORD_SECONDS} seconds`
  if (s.comparing === 'attempt') return 'Playing your recording'
  if (s.comparing === 'target') return 'Playing the target'
  if (s.buildCue) return s.buildCue
  return s.state === 'recorded' ? 'Recorded. Compare it, then Say it.' : 'Say it after the voice.'
}

export function AttemptRecorder({
  getTarget,
  getRate = DEFAULT_RATE,
  onCompare,
  onRecord,
  onSayIt,
  lang,
  dock = true,
  buildCue = '',
  building = false,
}: {
  getTarget: () => PhraseAudio
  /** The playback rate of the current speed mode, read when the target plays. */
  getRate?: () => number
  /** Called when the target and the attempt play back to back. */
  onCompare?: () => void
  /** Stops the app's own audio, so the microphone does not hear it. */
  onRecord?: () => void
  /** Docks the buttons above the tab bar on phones; off where another bar holds that place. */
  dock?: boolean
  /** The Build up step shown in the status line while it runs, so a phone sees it. */
  buildCue?: string
  /** Build up is running, so the buttons that would talk over it are off. */
  building?: boolean
  /** Goes on to Say it, where the answer is hidden and checked. */
  onSayIt: () => void
  lang: LangCode
}) {
  const [state, setState] = useState<State>('idle')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [micMessage, setMicMessage] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const attemptRef = useRef<HTMLAudioElement | null>(null)
  const compareRef = useRef(0)
  const mounted = useAlive()
  const [comparing, setComparing] = useState<'off' | 'attempt' | 'target'>('off')
  useEffect(
    () => () => {
      clearTimeout(timerRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  useEffect(
    () => () => {
      compareRef.current += 1
      attemptRef.current?.pause()
    },
    [],
  )

  const stop = () => {
    clearTimeout(timerRef.current)
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const start = async () => {
    if (comparing !== 'off') stopCompare()
    onRecord?.()
    setError('')
    setMicMessage('')
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicMessage('Microphone not available. Choose Say it to type.')
      return
    }
    // The tap shows at once; the microphone can take a moment, and the recording starts when it is ready.
    setStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      const mimeType = pickMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        if (!mounted.current) return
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
      setStarting(false)
      timerRef.current = setTimeout(stop, MAX_RECORD_SECONDS * 1000)
    } catch (err) {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (!mounted.current) return
      setMicMessage(
        MIC_LINE[micError(err).code] ?? 'Microphone not available. Choose Say it to type.',
      )
      setStarting(false)
      setState('idle')
    }
  }

  const stopCompare = () => {
    compareRef.current += 1
    attemptRef.current?.pause()
    getTarget().stop()
    setComparing('off')
  }

  // The target is unlocked in the tap; the attempt plays first, so it needs no unlock of its own.
  const compare = () => {
    if (comparing !== 'off') return stopCompare()
    if (!url) return
    const target = getTarget()
    target.unlock()
    onCompare?.()
    setError('')
    const id = ++compareRef.current
    const el = (attemptRef.current ??= new Audio())
    const current = () => id === compareRef.current
    void (async () => {
      try {
        setComparing('attempt')
        await playToEnd(el, url)
        if (!current()) return
        setComparing('target')
        await target.playSpan(null, getRate())
      } catch (err) {
        if (current()) setError(audioErrorMessage(err))
      } finally {
        if (current()) setComparing('off')
      }
    })()
  }

  const status = statusText({
    state,
    starting,
    comparing,
    buildCue: state === 'idle' || state === 'recorded' ? buildCue : '',
  })

  return (
    <div className="attempt">
      <h2 className="sr-only">Your turn</h2>
      <Dock label="Record yourself" docked={dock}>
        <div className="attempt-actions">
          {state === 'recording' ? (
            <button className="btn tone tone-record live span-all" onClick={stop}>
              Stop
            </button>
          ) : (
            <button
              className={
                state === 'recorded'
                  ? 'btn tone tone-record tone-outline'
                  : 'btn tone tone-record span-all'
              }
              aria-disabled={starting}
              disabled={building}
              onClick={() => !starting && void start()}
            >
              {state === 'recorded'
                ? 'Record again'
                : `Record yourself in ${LANGUAGES[lang].label}`}
            </button>
          )}
          {state === 'recorded' && (
            <>
              <button
                className="btn iconed tone tone-compare"
                aria-pressed={comparing !== 'off'}
                aria-describedby="compare-order"
                disabled={building}
                onClick={compare}
              >
                <span className="seg-icon" aria-hidden="true">
                  {comparing === 'off' ? <PlayGlyph /> : <PlayingBars />}
                </span>
                Compare
              </button>
              <span id="compare-order" className="sr-only">
                Plays your recording, then the voice.
              </span>
              <button
                className="btn iconed tone tone-check"
                aria-label="Say it from memory"
                disabled={building}
                onClick={onSayIt}
              >
                <span className="seg-icon" aria-hidden="true">
                  <ChevronRight />
                </span>
                Say it
              </button>
            </>
          )}
        </div>
        <StatusLine className={micMessage ? 'center mic-line' : 'center'}>
          {micMessage || status}
        </StatusLine>
      </Dock>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  )
}
