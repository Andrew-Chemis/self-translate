import { useEffect, useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS } from '../../shared/languages.ts'
import type { LangCode } from '../../shared/languages.ts'
import { hasJapanese } from '../../shared/sounds.ts'
import { getMeaning } from '../lib/api.ts'
import { errorCodeOf, errorMessage, speechErrorMessage } from '../lib/errors.ts'
import { NO_SPEECH_MESSAGE } from '../lib/phrases.ts'
import { typedLang } from '../../shared/script.ts'
import { useAlive } from '../lib/useAlive.ts'
import { PHASE_LABEL, useTranscribe } from '../lib/useTranscribe.ts'
import { useWide } from '../lib/useWide.ts'
import { FailureNotice, type Failure } from '../components/FailureNotice.tsx'
import { HeardResult, type Heard } from '../components/HeardResult.tsx'
import { recordStatus } from '../components/PracticePanel.tsx'
import { Recorder } from '../components/Recorder.tsx'

const LABEL = { ...PHASE_LABEL, working: 'Finding the meaning' }

interface SpeakFailure extends Failure {
  /** Whether sending the text again could help. */
  retry: boolean
}

/**
 * The Speak screen from the target language: say or type something in it, then see what it means
 * and say whether that is what you meant.
 */
export function TargetSpeak({
  targetLang,
  anonymous,
  idleStatus,
  onSignUp,
  onOpen,
}: {
  targetLang: LangCode
  anonymous: boolean
  /** The status line while nothing is recording. */
  idleStatus: React.ReactNode
  onSignUp: () => void
  /** Told when a result takes the composer's place, and when it gives it back. */
  onOpen: (open: boolean) => void
}) {
  const lang = LANGUAGES[targetLang]
  const wide = useWide()
  const [text, setText] = useState('')
  const [heard, setHeard] = useState<Heard | null>(null)
  const [failure, setFailure] = useState<SpeakFailure | null>(null)
  // Text no sentence could be made out of; the button stays off until it is edited.
  const [rejected, setRejected] = useState('')
  // What the last recording heard: text left as it was is shown as heard, not typed.
  const [spoken, setSpoken] = useState('')
  const { phase, setPhase, secondsLeft, start, stop } = useTranscribe({
    anonymous,
    bcp47: lang.bcp47,
    forSentence: true,
  })
  const alive = useAlive()
  const open = heard !== null
  useEffect(() => onOpen(open), [open, onOpen])

  const submit = async (value: string, typed: boolean) => {
    setPhase('working')
    setFailure(null)
    try {
      const meaning = await getMeaning(value, targetLang, { anonymous })
      if (!alive.current) return
      if (meaning.understood) {
        const { english, natural, literal, gloss, corrected } = meaning
        const translation = { natural, literal, gloss }
        setHeard({ raw: value, english, typed, translation, corrected })
        window.scrollTo?.(0, 0)
      } else {
        setRejected(value)
        setFailure({
          message: `We couldn't make out a ${lang.label} sentence.`,
          code: '',
          retry: false,
        })
      }
    } catch (err) {
      if (!alive.current) return
      const code = errorCodeOf(err)
      setFailure({ message: errorMessage(err), code, retry: !code.startsWith('cap_') })
    }
    setPhase('idle')
  }

  const startRecording = () => {
    const before = text
    setFailure(null)
    setRejected('')
    setText('')
    setSpoken('')
    // The tap must reach start() synchronously: the recorder sets its audio up before awaiting.
    start({
      onPartial: (partial) => setText(partial.slice(0, MAX_ENGLISH_CHARS)),
      onFinal: async (finalText) => {
        const value = finalText.trim().slice(0, MAX_ENGLISH_CHARS)
        // Japanese with no kana or kanji is noise or English, so nothing usable was said.
        if (!value || (targetLang === 'ja' && !hasJapanese(value))) {
          setText(before)
          setPhase('idle')
          setFailure({ message: NO_SPEECH_MESSAGE, code: '', retry: false })
          return
        }
        setText(value)
        setSpoken(value)
        await submit(value, false)
      },
      onError: (err) => {
        // Nothing was heard, so what was typed before the tap comes back.
        setText((now) => now || before)
        setFailure({
          message: speechErrorMessage(err, 'You can type it instead.'),
          code: errorCodeOf(err),
          retry: false,
        })
      },
    })
  }

  if (heard) {
    return (
      <HeardResult
        targetLang={targetLang}
        anonymous={anonymous}
        heard={heard}
        onSignUp={onSignUp}
        onBack={() => {
          setHeard(null)
          setText('')
          setSpoken('')
          window.scrollTo?.(0, 0)
        }}
        onRetake={() => {
          setHeard(null)
          window.scrollTo?.(0, 0)
          // Typed text stays to be edited; speech is recorded again, from this same tap.
          if (!heard.typed) startRecording()
        }}
      />
    )
  }

  const busy = phase !== 'idle'
  const value = text.trim()
  return (
    <div className="compose">
      <section className="card practice">
        <h2 className="hero">Say something in {lang.label}.</h2>
        <p className="speak-line">Say what you can. We show what we heard and what it means.</p>
        <div className="composer">
          <Recorder
            fieldFirst={wide}
            recording={phase === 'recording'}
            disabled={busy && phase !== 'recording'}
            onClick={phase === 'recording' ? stop : startRecording}
            ariaLabel={phase === 'recording' ? 'Stop recording' : undefined}
            label={LABEL[phase] ?? `Speak ${lang.label}`}
            status={recordStatus(phase, secondsLeft, idleStatus)}
            statusClass={anonymous ? 'start' : 'start tall'}
          >
            <label className="field">
              <span>{lang.label}</span>
              <textarea
                className="slot-field"
                lang={typedLang(targetLang, text)}
                value={text}
                rows={2}
                maxLength={MAX_ENGLISH_CHARS}
                readOnly={busy}
                placeholder={`Or type it in ${lang.label}${lang.hasReadings ? ' or romaji' : ''}`}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  if (!busy && value && value !== rejected) void submit(value, value !== spoken)
                }}
                onChange={(e) => {
                  setText(e.target.value)
                  setFailure(null)
                }}
              />
              <span className="muted small counter" aria-live="off">
                {text.length} / {MAX_ENGLISH_CHARS}
              </span>
            </label>
          </Recorder>
          <button
            className="btn primary wide translate"
            disabled={busy || !value || value === rejected}
            onClick={() => void submit(value, value !== spoken)}
          >
            Show the meaning
          </button>
          <FailureNotice
            failure={failure}
            anonymous={anonymous}
            onSignUp={onSignUp}
            onRetry={
              failure?.retry && value && !busy
                ? () => void submit(value, value !== spoken)
                : undefined
            }
          />
        </div>
      </section>
    </div>
  )
}
