import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import { scoreMatch, wordPercent, type MatchResult, type MatchTarget } from '../../shared/match.ts'
import { missedSounds, weakestMiss, type MissedSound } from '../../shared/sounds.ts'
import type { GlossEntry, Timings } from '../../shared/types.ts'
import { getTranscribeUrl } from '../lib/api.ts'
import { audioErrorMessage, type PhraseAudio } from '../lib/audio.ts'
import { transcribeAttempt } from '../lib/checkAttempt.ts'
import { recordMatch } from '../lib/phrases.ts'
import { micError } from '../lib/recorder.ts'
import { describeDue } from '../lib/review.ts'
import { playInMode } from '../lib/speed.ts'
import { CheckIcon, PlayGlyph, PlayingBars } from './Icons.tsx'
import { Dock } from './Dock.tsx'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'
import { SoundDrill } from './SoundDrill.tsx'
import { WordMarks } from './WordMarks.tsx'

type State = 'idle' | 'recording' | 'recorded'

type Check =
  | { status: 'none' }
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'done'; heard: string; match: MatchResult; misses: MissedSound[] }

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

function statusText(
  state: State,
  comparing: 'off' | 'attempt' | 'target',
  checking: boolean,
): string {
  if (state === 'recording') return `Recording · up to ${MAX_RECORD_SECONDS} seconds`
  if (comparing === 'attempt') return 'Playing your recording'
  if (comparing === 'target') return 'Playing the target'
  return checking ? 'Checking what you said' : ''
}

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
  const [error, setError] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const blobRef = useRef<Blob | null>(null)
  const [heard, setHeard] = useState<Check>({ status: 'none' })
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const attemptRef = useRef<HTMLAudioElement | null>(null)
  const compareRef = useRef(0)
  const [comparing, setComparing] = useState<'off' | 'attempt' | 'target'>('off')
  const [drill, setDrill] = useState<MissedSound | null>(null)
  const [backFromDrill, setBackFromDrill] = useState(false)
  const [saved, setSaved] = useState('')
  // Parts drilled to a pass since the last whole-phrase try; the drill already rated them.
  const drilledRef = useRef(new Set<string>())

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
    setError('')
    setHeard({ status: 'none' })
    setDrill(null)
    setBackFromDrill(false)
    setSaved('')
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
      const misses = missedSounds(check.lang, check.target, text)
      setHeard({ status: 'done', heard: text.trim(), match, misses })
      void trackFull(text, match.percent, misses.length > 0)
      // Stored for signed-in users only; a failed save does not change what is shown.
      if (!check.anonymous && check.savedId) {
        void recordMatch(check.savedId, match.percent).catch(() => {})
      }
    } catch {
      setHeard({ status: 'failed' })
    }
  }

  // Progress is saved the moment the check ends; the learning code loads only when it is needed.
  const trackFull = async (transcript: string, percent: number, missed: boolean) => {
    if (!check?.learnKey) return
    const { learnKey, lang, target, anonymous } = check
    try {
      const learn = await import('../lib/learn.ts')
      const recorded = await learn.recordFullAttempt(learn.learnStore(anonymous), {
        lang,
        phraseKey: learnKey,
        translation: target,
        transcript,
        matchPercent: percent,
        drilled: drilledRef.current,
      })
      drilledRef.current = new Set()
      const at = recorded.nextDue?.at
      setSaved(
        missed && at
          ? `Progress saved. What you missed comes back ${describeDue(at, new Date())}.`
          : 'Progress saved.',
      )
    } catch {
      // progress is a bonus; a failed save never blocks the check
    }
  }

  const trackDrill = async (drilled: MissedSound, passed: boolean) => {
    if (!check?.learnKey) return
    const { learnKey, lang, target, anonymous } = check
    try {
      const [learn, parts] = await Promise.all([
        import('../lib/learn.ts'),
        import('../../shared/parts.ts'),
      ])
      const part = {
        id: parts.partId(lang, 'sound', drilled.unit),
        lang,
        kind: 'sound' as const,
        surface: drilled.unit,
        reading: drilled.unit,
        meaning: '',
      }
      await learn.recordDrill(learn.learnStore(anonymous), {
        lang,
        phraseKey: learnKey,
        translation: target,
        part,
        heard: passed,
      })
      if (passed) drilledRef.current.add(part.id)
    } catch {
      // see trackFull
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

  // The drill plays the word's slow clip, or the whole phrase slowly when no word timing exists.
  const playWord = (wordIndex: number) => {
    const player = getTarget()
    player.unlock()
    const span = check?.timings?.words[wordIndex]
    setError('')
    playInMode(player, 'slow', span ? { span, kind: 'words' } : null).catch((err: unknown) =>
      setError(audioErrorMessage(err)),
    )
  }

  const misses = heard.status === 'done' ? heard.misses : []
  const weakest = weakestMiss(misses)
  const missedUnits = [...new Set(misses.map((m) => m.unit))].join(' ')

  const status = statusText(state, comparing, heard.status === 'checking')

  return (
    <div className="attempt">
      <h2>Your turn</h2>
      <p className="muted small">Repeat it out loud, then listen back next to the target.</p>
      <Dock label="Record yourself" docked={dock}>
        <div className="attempt-actions">
          {state !== 'recording' ? (
            <button
              className={state === 'recorded' ? 'btn' : 'btn span-all'}
              onClick={() => void start()}
            >
              {state === 'recorded' ? 'Record again' : 'Record yourself'}
            </button>
          ) : (
            <button className="btn danger span-all" onClick={stop}>
              Stop
            </button>
          )}
          {state === 'recorded' && (
            <>
              <button className="btn iconed" aria-pressed={comparing !== 'off'} onClick={compare}>
                <span className="seg-icon" aria-hidden="true">
                  {comparing === 'off' ? <PlayGlyph /> : <PlayingBars />}
                </span>
                Compare
              </button>
              {check && (
                <button
                  className="btn iconed"
                  aria-disabled={heard.status === 'checking'}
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
        <StatusLine>{status}</StatusLine>
      </Dock>
      {check && (
        <div className="missed-sounds">
          <button
            className="btn"
            disabled={!weakest || drill !== null}
            onClick={() => setDrill(weakest)}
          >
            Drill the weakest sound
          </button>
          <p>
            {weakest && (
              <>
                Sounds the speech check didn&apos;t hear:{' '}
                <strong lang={LANGUAGES[check.lang].bcp47}>{missedUnits}</strong>
              </>
            )}
          </p>
        </div>
      )}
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
            afterDrill={backFromDrill}
            saved={saved}
          />
        )}
        {heard.status === 'done' && drill && check && (
          <SoundDrill
            key={`${drill.wordIndex}:${drill.unit}`}
            lang={check.lang}
            entry={check.target.gloss[drill.wordIndex] as GlossEntry}
            unit={drill.unit}
            anonymous={check.anonymous}
            onPlayWord={() => playWord(drill.wordIndex)}
            onResult={(heardIt, _attempt, last) => {
              if (last) void trackDrill(drill, heardIt)
            }}
            onBack={() => {
              setDrill(null)
              setBackFromDrill(true)
            }}
          />
        )}
      </div>
    </div>
  )
}

function HeardAs({
  heard,
  match,
  lang,
  afterDrill,
  saved,
}: {
  heard: string
  match: MatchResult
  lang: string
  afterDrill: boolean
  saved: string
}) {
  return (
    <div className="heard">
      <p>
        Heard as: <strong lang={lang}>{heard || 'nothing'}</strong>
      </p>
      <p>
        Words recognised: <strong>{wordPercent(match.words)}%</strong>
      </p>
      <WordMarks words={match.words} lang={lang} showMisses />
      <p className="muted small saved-note">{saved}</p>
      {afterDrill && <p>Now record the whole phrase again.</p>}
      <p className="muted small">
        This is what the speech engine understood, not a pronunciation grade. A match can be lower
        when it writes a word differently from the target.
      </p>
    </div>
  )
}
