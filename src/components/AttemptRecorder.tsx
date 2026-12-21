import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import {
  notHeardWords,
  scoreMatch,
  type MatchResult,
  type MatchTarget,
} from '../../shared/match.ts'
import { missedSounds, type MissedSound } from '../../shared/sounds.ts'
import type { Timings } from '../../shared/types.ts'
import { getTranscribeUrl } from '../lib/api.ts'
import { audioErrorMessage, type PhraseAudio } from '../lib/audio.ts'
import { transcribeAttempt } from '../lib/checkAttempt.ts'
import { recordMatch } from '../lib/phrases.ts'
import { micError } from '../lib/recorder.ts'
import { useLearnTracking } from '../lib/useLearnTracking.ts'
import { CheckIcon, PlayGlyph, PlayingBars } from './Icons.tsx'
import { Dock } from './Dock.tsx'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'
import { CheckNote } from './CheckNote.tsx'
import { NotHeard } from './NotHeard.tsx'
import { WordMarks } from './WordMarks.tsx'

type State = 'idle' | 'recording' | 'recorded'

type Check =
  | { status: 'none' }
  | { status: 'checking' }
  | { status: 'failed' }
  | {
      status: 'done'
      heard: string
      match: MatchResult
      misses: MissedSound[]
      /** Words heard before the drill that came just before this check, to show next to it. */
      before: WordCount | null
    }

interface WordCount {
  heard: number
  total: number
}

const countWords = (match: MatchResult): WordCount => {
  const compared = match.words.filter((w) => w.matched !== null)
  return { heard: compared.filter((w) => w.matched).length, total: compared.length }
}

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
  checking: boolean
  outcome: string
  buildCue: string
}): string {
  if (s.starting) return 'Starting the microphone'
  if (s.state === 'recording') return `Recording · up to ${MAX_RECORD_SECONDS} seconds`
  if (s.comparing === 'attempt') return 'Playing your recording'
  if (s.comparing === 'target') return 'Playing the target'
  if (s.checking) return 'Checking what you said'
  if (s.buildCue || s.outcome) return s.buildCue || s.outcome
  return s.state === 'recorded' ? 'Recorded. Compare it, or check it.' : 'Say it after the voice.'
}

/** The one-line result for the status line: how many words were heard and which were not. */
function outcomeLine(match: MatchResult): string {
  const { heard, total } = countWords(match)
  const missed = notHeardWords(match.words)
  const count = `Heard ${heard} of ${total} words.`
  return missed.length > 0 ? `Not heard: ${missed.join(' ')}. ${count}` : count
}

export function AttemptRecorder({
  getTarget,
  getRate = DEFAULT_RATE,
  onCompare,
  check,
  dock = true,
  buildCue = '',
  building = false,
  onBuildFrom,
}: {
  getTarget: () => PhraseAudio
  /** The playback rate of the current speed mode, read when the target plays. */
  getRate?: () => number
  /** Called when the target and the attempt play back to back. */
  onCompare?: () => void
  /** Docks the buttons above the tab bar on phones; off where another bar holds that place. */
  dock?: boolean
  /** The Build up step shown in the status line while it runs, so a phone sees it. */
  buildCue?: string
  /** Build up is running, so the buttons that would talk over it are off. */
  building?: boolean
  /** Starts Build up at a chunk, offered when the attempt stopped before the end. */
  onBuildFrom?: (chunk: number) => void
  /** Enables the optional "Heard as" step for this phrase. */
  check?: {
    lang: LangCode
    target: MatchTarget
    /** Word spans of the phrase audio, for the slow clip of a word in the drill. */
    timings?: Timings | null | undefined
    anonymous: boolean
    /** A saved phrase's id; its best match is stored. Anonymous users store nothing. */
    savedId?: string | undefined
    /** The key progress is kept under: a saved phrase's id, or a sample phrase's id for a visitor. */
    learnKey?: string | undefined
  }
}) {
  const [state, setState] = useState<State>('idle')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const blobRef = useRef<Blob | null>(null)
  const [heard, setHeard] = useState<Check>({ status: 'none' })
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const attemptRef = useRef<HTMLAudioElement | null>(null)
  const compareRef = useRef(0)
  const mounted = useRef(true)
  // The current recording; a check of an earlier one is dropped when it answers late.
  const take = useRef(0)
  const [comparing, setComparing] = useState<'off' | 'attempt' | 'target'>('off')
  const [afterDrill, setAfterDrill] = useState(false)
  const [saved, setSaved] = useState('')
  const focusedFor = useRef('')
  const [drillKey, setDrillKey] = useState(0)
  // Words heard when a drill ended, so the next check can say what changed.
  const beforeRef = useRef<WordCount | null>(null)
  const resultRef = useRef<HTMLDivElement | null>(null)
  const resultHeading = useRef<HTMLHeadingElement | null>(null)
  const tracking = useLearnTracking(check)

  useEffect(
    () => () => {
      clearTimeout(timerRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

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
    take.current += 1
    setError('')
    setHeard({ status: 'none' })
    setAfterDrill(false)
    setSaved('')
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot record your attempt.')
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
      setStarting(false)
      timerRef.current = setTimeout(stop, MAX_RECORD_SECONDS * 1000)
    } catch (err) {
      if (!mounted.current) return
      setError(micError(err).message)
      setStarting(false)
      setState('idle')
    }
  }

  const checkAttempt = async () => {
    const blob = blobRef.current
    if (!blob || !check) return
    const id = take.current
    setHeard({ status: 'checking' })
    setSaved('')
    try {
      const text = await transcribeAttempt(blob, () =>
        getTranscribeUrl({ anonymous: check.anonymous, language: LANGUAGES[check.lang].bcp47 }),
      )
      if (id !== take.current) return
      const match = scoreMatch(check.lang, check.target, text)
      const misses = missedSounds(check.lang, check.target, text)
      const before = beforeRef.current
      beforeRef.current = null
      setHeard({ status: 'done', heard: text.trim(), match, misses, before })
      setDrillKey((k) => k + 1)
      setAfterDrill(false)
      void tracking
        .trackFull(text, match.percent, { typed: false, missed: misses.length > 0 })
        .then(setSaved)
      // Stored for signed-in users only; a failed save does not change what is shown.
      if (!check.anonymous && check.savedId) {
        void recordMatch(check.savedId, match.percent).catch(() => {})
      }
    } catch {
      if (id === take.current) setHeard({ status: 'failed' })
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

  // The result opens in view: a miss would otherwise sit below the fold, past the docked bar.
  useEffect(() => {
    if (heard.status !== 'done') return
    const quiet = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    resultRef.current?.scrollIntoView({ behavior: quiet ? 'auto' : 'smooth', block: 'start' })
    // Focus moves only on a phrase's first check; later checks are announced by the status line.
    const phrase = check?.target.natural ?? ''
    if (focusedFor.current !== phrase) {
      focusedFor.current = phrase
      resultHeading.current?.focus({ preventScroll: true })
    }
  }, [heard, check?.target.natural])

  const outcome = heard.status === 'done' ? outcomeLine(heard.match) : ''
  const status = statusText({
    state,
    starting,
    comparing,
    checking: heard.status === 'checking',
    outcome,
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
                : `Record yourself${check ? ` in ${LANGUAGES[check.lang].label}` : ''}`}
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
              {check && (
                <button
                  className="btn iconed tone tone-check"
                  aria-disabled={heard.status === 'checking'}
                  disabled={building}
                  onClick={() => heard.status !== 'checking' && void checkAttempt()}
                >
                  <span
                    className={heard.status === 'checking' ? 'seg-icon pulsing' : 'seg-icon'}
                    aria-hidden="true"
                  >
                    <CheckIcon />
                  </span>
                  Check
                </button>
              )}
            </>
          )}
        </div>
        <StatusLine className="center">{status}</StatusLine>
      </Dock>
      {error && <Notice kind="error">{error}</Notice>}
      <div aria-live="polite">
        {heard.status === 'failed' && (
          <Notice kind="error" onRetry={() => void checkAttempt()} retryLabel="Check again">
            The check did not go through. Your recording is still here.
          </Notice>
        )}
      </div>
      {heard.status === 'done' && check && (
        <div className="heard check-result" ref={resultRef}>
          <h3 ref={resultHeading} tabIndex={-1}>
            What the check heard
          </h3>
          <NotHeard
            key={drillKey}
            lang={check.lang}
            target={check.target}
            timings={check.timings}
            anonymous={check.anonymous}
            words={heard.match.words}
            misses={heard.misses}
            getTarget={getTarget}
            tracking={tracking}
            tracked={saved !== ''}
            onBuildFrom={onBuildFrom}
            onDrillEnd={() => {
              beforeRef.current = countWords(heard.match)
              setAfterDrill(true)
            }}
          >
            <CheckNote
              count={`${countWords(heard.match).heard} of ${countWords(heard.match).total} words heard.`}
            />
          </NotHeard>
          <p>
            Heard as: <strong lang={LANGUAGES[check.lang].bcp47}>{heard.heard || 'nothing'}</strong>
          </p>
          <WordMarks words={heard.match.words} lang={LANGUAGES[check.lang].bcp47} showMisses />
          {heard.before && (
            <p>
              Before: {heard.before.heard} of {heard.before.total} words. Now:{' '}
              {countWords(heard.match).heard} of {countWords(heard.match).total}.
            </p>
          )}
          <p className="muted small saved-note">{saved}</p>
          {afterDrill && <p>Now record the whole phrase again.</p>}
        </div>
      )}
    </div>
  )
}
