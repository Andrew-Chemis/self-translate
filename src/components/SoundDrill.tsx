import { useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { soundHeard } from '../../shared/sounds.ts'
import type { GlossEntry } from '../../shared/types.ts'
import { errorMessage } from '../lib/errors.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../lib/phrases.ts'
import { useTranscribe } from '../lib/useTranscribe.ts'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'

const DRILL_TRIES = 3

type Result = 'idle' | 'heard' | 'missed'

/**
 * One sound, drilled on the word that holds it: hear the word slowly, say it alone, up to a few
 * tries, then go back to the full phrase. A learner without a microphone types the word instead.
 */
export function SoundDrill({
  lang,
  entry,
  unit,
  isHeard,
  anonymous,
  tries = DRILL_TRIES,
  onPlayWord,
  onResult,
  onBack,
  backLabel = 'Back to the full phrase',
}: {
  lang: LangCode
  entry: GlossEntry
  /** What is being drilled, shown in the heading. */
  unit: string
  /** Whether a transcript of the word said alone contains it; defaults to the unit as a sound. */
  isHeard?: ((text: string) => boolean) | undefined
  anonymous: boolean
  tries?: number
  /** Plays the word's slow clip. */
  onPlayWord: () => void
  /** Called after each try: whether the sound was heard, the try number and whether it was the last. */
  onResult?: ((heard: boolean, attempt: number, last: boolean) => void) | undefined
  onBack: () => void
  backLabel?: string
}) {
  const l = LANGUAGES[lang]
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result>('idle')
  const [heardText, setHeardText] = useState('')
  const [error, setError] = useState('')
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const { phase, setPhase, partial, secondsLeft, start, stop } = useTranscribe({
    anonymous,
    bcp47: l.bcp47,
  })

  const done = result === 'heard' || attempt >= tries
  const busy = phase !== 'idle' && phase !== 'recording'

  const finish = (text: string) => {
    const heard = isHeard ? isHeard(text) : soundHeard(lang, entry, unit, text)
    const n = attempt + 1
    setAttempt(n)
    setHeardText(text)
    setResult(heard ? 'heard' : 'missed')
    setPhase('idle')
    onResult?.(heard, n, heard || n >= tries)
  }

  const record = () => {
    setError('')
    start({
      onFinal: (text) => {
        const outcome = transcriptOutcome(text)
        if (!outcome.text) {
          setPhase('idle')
          setError(outcome.error || NO_SPEECH_MESSAGE)
          return
        }
        finish(outcome.text)
      },
      onError: (err) => {
        setError(errorMessage(err))
        setTyping(true)
      },
    })
  }

  const submitTyped = () => {
    const text = typed.trim()
    if (!text || done) return
    setError('')
    finish(text)
  }

  let status = ''
  if (phase === 'recording') status = `Listening · ${secondsLeft}s left`
  else if (phase !== 'idle') status = 'Checking'
  else if (result === 'heard') status = `Heard ${unit}. Well done.`
  else if (result === 'missed')
    status = done
      ? `Still not heard after ${tries} tries.`
      : `Not heard yet. Try ${attempt + 1} of ${tries}.`

  let heardLine = ''
  if (phase === 'recording') heardLine = partial
  else if (heardText) heardLine = `Heard as: ${heardText}`

  return (
    <section className="drill" aria-label={`Drill the sound ${unit}`}>
      <h3>
        Drill the sound <span lang={l.bcp47}>{unit}</span>
      </h3>
      <p className="muted small">
        The word is <strong lang={l.bcp47}>{entry.word}</strong>
        {entry.meaning ? ` (${entry.meaning})` : ''}. Hear it slowly, then say it alone.
      </p>
      <div className="row drill-actions">
        <button className="btn" onClick={onPlayWord} disabled={busy || phase === 'recording'}>
          Hear it slowly
        </button>
        {!typing && (
          <button
            className="btn primary"
            disabled={done || busy}
            onClick={phase === 'recording' ? stop : record}
          >
            {phase === 'recording' ? 'Stop' : 'Say the word'}
          </button>
        )}
        <button
          className="btn small"
          aria-pressed={typing}
          disabled={done || busy || phase === 'recording'}
          onClick={() => setTyping((t) => !t)}
        >
          {typing ? 'Say it aloud' : 'Type it instead'}
        </button>
      </div>
      {typing && (
        <div className="slot-row">
          <div className="slot">
            <textarea
              aria-label={`Type the word in ${l.label}`}
              lang={l.bcp47}
              value={typed}
              maxLength={MAX_ENGLISH_CHARS}
              placeholder={`Type it in ${l.label}`}
              disabled={done}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <button
            className="btn primary"
            disabled={done || busy || !typed.trim()}
            onClick={submitTyped}
          >
            Check
          </button>
        </div>
      )}
      <StatusLine>{status}</StatusLine>
      <p className="muted small drill-heard" lang={l.bcp47}>
        {heardLine}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      <button className="btn" onClick={onBack}>
        {backLabel}
      </button>
    </section>
  )
}
