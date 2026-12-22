import { useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { soundHeard } from '../../shared/sounds.ts'
import { scoreTyped } from '../../shared/typed.ts'
import type { GlossEntry } from '../../shared/types.ts'
import { soundBank } from '../../shared/wordBank.ts'
import { errorMessage } from '../lib/errors.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../lib/phrases.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { soundLabel, wordLabel } from '../../shared/script.ts'
import { useTranscribe } from '../lib/useTranscribe.ts'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'
import { WordBank } from './WordBank.tsx'

const DRILL_TRIES = 3

type Result = 'idle' | 'heard' | 'missed'

function drillStatus(s: {
  phase: string
  secondsLeft: number
  awaitingRating: boolean
  /** The typed text spells the word. */
  spelled: boolean
  wordName: string
  typing: boolean
  result: Result
  done: boolean
  attempt: number
  tries: number
  unitName: string
  checkedText: string
}): string {
  if (s.phase === 'recording') return `Listening · ${s.secondsLeft}s left`
  if (s.phase !== 'idle') return 'Checking'
  if (s.awaitingRating) {
    return s.spelled
      ? 'Typed correctly. Now say it aloud, then rate it.'
      : `Not a match, because you typed ${s.checkedText} and the word is ${s.wordName}: say it aloud, then rate it.`
  }
  if (s.typing && s.result === 'heard') return 'Marked as said, from your own rating.'
  if (s.typing && s.result === 'missed') return 'Marked not yet, so it stays in your review.'
  if (s.result === 'heard') return `Heard ${s.unitName} in what you said.`
  if (s.result === 'missed') {
    if (!s.done) return `Not heard yet, so try again (${s.attempt + 1} of ${s.tries}).`
    const after = s.tries > 1 ? ` after ${s.tries} tries` : ''
    return `Not heard${after}, so it stays in your review.`
  }
  return ''
}

/** The back button is the brand action when it moves on to the next item. */
const backClass = (advancing: boolean) => (advancing ? 'btn primary' : 'btn')

/** The word with its meaning folded into the one parenthesis: と (to, meaning "and"). */
function wordWithMeaning(name: string, meaning: string): string {
  if (!meaning) return name
  return name.endsWith(')')
    ? `${name.slice(0, -1)}, meaning "${meaning}")`
    : `${name} (meaning "${meaning}")`
}

/**
 * One sound or word, drilled on the word that holds it: hear the word slowly, say it alone, up to a
 * few tries, then go back. Without a microphone the learner assembles or types the word, says it
 * aloud and rates themself, because typed text cannot show a sound was said. Every control stays
 * mounted and in place when the mode changes.
 */
export function SoundDrill({
  lang,
  entry,
  unit,
  kind = 'sound',
  isHeard,
  anonymous,
  tries = DRILL_TRIES,
  onPlayWord,
  onResult,
  onBack,
  backLabel = 'Back to the full phrase',
  advancing = false,
}: {
  lang: LangCode
  entry: GlossEntry
  /** What is being drilled: a sound, or the word itself. */
  unit: string
  kind?: 'sound' | 'word'
  /** Whether a transcript of the word said alone contains it; defaults to the unit as a sound. */
  isHeard?: ((text: string) => boolean) | undefined
  anonymous: boolean
  tries?: number
  /** Plays the word's clip, slowly or at normal speed. */
  onPlayWord: (speed: 'slow' | 'normal') => void
  /**
   * Called after each try: whether it was heard, the try number, whether it was the last and
   * whether the learner typed or assembled the word, which proves nothing about a sound.
   */
  onResult?: ((heard: boolean, attempt: number, last: boolean, typed: boolean) => void) | undefined
  onBack: () => void
  backLabel?: string
  /** The button moves on to the next item, so it is the brand action. */
  advancing?: boolean
}) {
  const l = LANGUAGES[lang]
  const { script } = usePrefs()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result>('idle')
  const [heardText, setHeardText] = useState('')
  const [error, setError] = useState('')
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [checkedText, setCheckedText] = useState('')
  const [spelled, setSpelled] = useState(true)
  const { phase, setPhase, partial, secondsLeft, start, stop } = useTranscribe({
    anonymous,
    bcp47: l.bcp47,
  })

  const unitName = kind === 'sound' ? soundLabel(unit, script, l.hasReadings) : unit
  const wordName = wordLabel(entry, script, l.hasReadings)
  const done = result === 'heard' || attempt >= tries
  const busy = phase !== 'idle' && phase !== 'recording'
  const failedAll = done && result === 'missed'
  const awaitingRating = typing && checkedText !== '' && !done

  const finish = (text: string) => {
    const heard = isHeard ? isHeard(text) : soundHeard(lang, entry, unit, text)
    const n = attempt + 1
    setAttempt(n)
    setHeardText(text)
    setResult(heard ? 'heard' : 'missed')
    setPhase('idle')
    onResult?.(heard, n, heard || n >= tries, false)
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

  const checkTyped = () => {
    const text = typed.trim()
    if (!text || done) return
    setError('')
    setCheckedText(text)
    setSpelled(
      scoreTyped(lang, { natural: entry.word, gloss: [entry] }, text).words.every((w) => w.matched),
    )
  }

  // Typed text proves nothing about a sound, so the learner says whether they said it.
  const rate = (said: boolean) => {
    setAttempt(tries)
    setResult(said ? 'heard' : 'missed')
    setHeardText('')
    onResult?.(said, tries, true, true)
  }

  const status = drillStatus({
    phase,
    secondsLeft,
    awaitingRating,
    spelled,
    wordName,
    typing,
    result,
    done,
    attempt,
    tries,
    unitName,
    checkedText,
  })

  let heardLine = ''
  if (phase === 'recording') heardLine = partial
  else if (heardText) heardLine = `Heard as: ${heardText}`

  const recording = phase === 'recording'
  let primaryLabel = 'Say the word'
  let primaryAction = record
  let primaryTone = 'tone-record'
  let primaryLive = false
  if (awaitingRating) {
    primaryLabel = 'I said it'
    primaryAction = () => rate(true)
    primaryTone = 'tone-check'
  } else if (typing) {
    primaryLabel = 'Check the word'
    primaryAction = checkTyped
    primaryTone = 'tone-check'
  } else if (recording) {
    primaryLabel = 'Stop'
    primaryAction = stop
    primaryLive = true
  }
  const primaryDisabled = !awaitingRating && (done || busy || (typing && !typed.trim()))

  return (
    <section className="drill" aria-label={`Drill ${unitName}`}>
      <h3>
        Drill <span lang={l.bcp47}>{unitName}</span>
      </h3>
      <p className="muted small">
        The word is <strong lang={l.bcp47}>{wordWithMeaning(wordName, entry.meaning)}</strong>. Hear
        it slowly, then say it alone.
      </p>
      <DrillActions
        busy={busy}
        recording={recording}
        typing={typing}
        failedAll={failedAll}
        rating={awaitingRating}
        onNotYet={() => rate(false)}
        primary={{
          label: primaryLabel,
          disabled: primaryDisabled,
          run: primaryAction,
          tone: primaryTone,
          live: primaryLive,
        }}
        onPlayWord={onPlayWord}
        onToggleTyping={() => setTyping((t) => !t)}
      />
      <StatusLine>{status}</StatusLine>
      <DrillSlot
        typing={typing}
        typed={typed}
        done={done}
        heardLine={heardLine}
        lang={l.bcp47}
        label={l.label}
        onType={setTyped}
      />
      <p className="muted small drill-note">
        {failedAll && !typing
          ? 'A short word said alone is often misheard. Compare yourself with the word instead.'
          : ''}
      </p>
      {typing && (
        <WordBank
          tokens={soundBank(lang, entry)}
          script={script}
          hasReadings={l.hasReadings}
          lang={l.bcp47}
          glue=""
          label="Build the word from its sounds"
          disabled={done}
          onChange={setTyped}
        />
      )}
      {error && <Notice kind="error">{error}</Notice>}
      <button className={backClass(advancing)} onClick={onBack}>
        {backLabel}
      </button>
    </section>
  )
}

function DrillActions({
  busy,
  recording,
  typing,
  failedAll,
  rating,
  onNotYet,
  primary,
  onPlayWord,
  onToggleTyping,
}: {
  busy: boolean
  recording: boolean
  typing: boolean
  failedAll: boolean
  /** Typed text was checked: the primary button and the last one become the self-rating. */
  rating: boolean
  onNotYet: () => void
  primary: { label: string; disabled: boolean; run: () => void; tone: string; live: boolean }
  onPlayWord: (speed: 'slow' | 'normal') => void
  onToggleTyping: () => void
}) {
  return (
    <div className="drill-actions">
      <button className="btn" onClick={() => onPlayWord('slow')} disabled={busy || recording}>
        Hear it slowly
      </button>
      <button
        className={`btn tone ${primary.tone}${primary.live ? ' live' : ''}`}
        disabled={primary.disabled}
        onClick={primary.run}
      >
        {primary.label}
      </button>
      <button
        className="btn"
        aria-pressed={typing}
        disabled={busy || recording || rating}
        onClick={onToggleTyping}
      >
        {typing ? 'Say it aloud' : 'Type it instead'}
      </button>
      <button
        className={rating ? 'btn' : 'btn tone tone-compare'}
        style={{ visibility: failedAll || rating ? 'visible' : 'hidden' }}
        disabled={!failedAll && !rating}
        onClick={rating ? onNotYet : () => onPlayWord('normal')}
      >
        {rating ? 'Not yet' : 'Compare'}
      </button>
    </div>
  )
}

/** One fixed box: what was heard, or the text field the learner types in. */
function DrillSlot({
  typing,
  typed,
  done,
  heardLine,
  lang,
  label,
  onType,
}: {
  typing: boolean
  typed: string
  done: boolean
  heardLine: string
  lang: string
  label: string
  onType: (text: string) => void
}) {
  return (
    <div className="slot drill-slot">
      {typing ? (
        <textarea
          aria-label={`Type the word in ${label}`}
          lang={lang}
          value={typed}
          maxLength={MAX_ENGLISH_CHARS}
          placeholder={`Type it in ${label}`}
          disabled={done}
          onChange={(e) => onType(e.target.value)}
        />
      ) : (
        <p className={heardLine ? '' : 'muted'} lang={heardLine ? lang : undefined}>
          {heardLine || 'What you say appears here.'}
        </p>
      )}
    </div>
  )
}
