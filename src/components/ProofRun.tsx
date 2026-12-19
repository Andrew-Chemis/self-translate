import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { partsOfPhrase, type Part } from '../../shared/parts.ts'
import {
  PROOF_LEARNER_TURNS,
  PROOF_MAX_PARTS,
  PROOF_MAX_TEXT_CHARS,
  proofScore,
  retestAt,
  SCENARIOS,
  turnMatch,
  weekStart,
  type ProofLine,
  type Scenario,
  type ProofTurnResult,
  type ScoredTurn,
} from '../../shared/proof.ts'
import { ApiRequestError, proofTurn } from '../lib/api.ts'
import { PhraseAudio } from '../lib/audio.ts'
import { formatDay } from '../../shared/dates.ts'
import { errorMessage } from '../lib/errors.ts'
import { learnStore, recordProofTurn, registerPhrases } from '../lib/learn.ts'
import type { DeckPhrase, ProofRecord } from '../lib/learnTypes.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../lib/phrases.ts'
import { useTranscribe } from '../lib/useTranscribe.ts'
import { Notice } from './Notice.tsx'
import { SignUpPrompt } from './SignUpPrompt.tsx'
import { StatusLine } from './StatusLine.tsx'

/** The same scenario all week, a different one the next. */
export function scenarioFor(now: Date): Scenario {
  const week = Math.floor(Date.parse(`${weekStart(now)}T00:00:00Z`) / (7 * 24 * 3_600_000))
  return SCENARIOS[week % SCENARIOS.length] as Scenario
}

/** The words of the learner's own phrases, once each, as the parts a proof listens for. */
export function wordsInPlay(phrases: readonly DeckPhrase[]): Part[] {
  const seen = new Map<string, Part>()
  for (const phrase of phrases) {
    for (const { id, lang, kind, surface, reading, meaning } of partsOfPhrase(
      phrase.lang,
      phrase.translation,
    )) {
      if (kind === 'word' && !seen.has(id))
        seen.set(id, { id, lang, kind, surface, reading, meaning })
    }
  }
  return [...seen.values()].slice(0, PROOF_MAX_PARTS)
}

type Phase = 'loading' | 'empty' | 'ready' | 'running' | 'done'
type SaveState = 'saving' | 'saved' | 'failed'

/**
 * The weekly proof: a short role-play with an AI partner who uses the learner's own phrases. Each
 * learner turn is scored and saved the moment it ends; the finished proof keeps scores and text,
 * never the recording, and sets a retest a week out.
 */
export function ProofRun({
  lang,
  anonymous,
  onSignUp,
  onClose,
  onSaved,
}: {
  lang: LangCode
  anonymous: boolean
  onSignUp: () => void
  onClose: () => void
  onSaved: (proof: ProofRecord) => void
}) {
  const l = LANGUAGES[lang]
  const store = learnStore(anonymous)
  const [phase, setPhase] = useState<Phase>('loading')
  const [words, setWords] = useState<Part[]>([])
  const [lines, setLines] = useState<ProofLine[]>([])
  const [scored, setScored] = useState<ScoredTurn[]>([])
  const [current, setCurrent] = useState<ProofTurnResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; cap: boolean } | null>(null)
  const [pending, setPending] = useState('')
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<ProofRecord | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saving')
  const audioRef = useRef<PhraseAudio | null>(null)
  const [scenario] = useState(() => scenarioFor(new Date()))
  const {
    phase: rec,
    setPhase: setRec,
    partial,
    secondsLeft,
    start,
    stop,
  } = useTranscribe({
    anonymous,
    bcp47: l.bcp47,
  })

  useEffect(() => {
    let live = true
    void (async () => {
      const phrases = await store.recentPhrases(lang, 6).catch(() => [])
      if (!live) return
      const inPlay = wordsInPlay(phrases)
      setWords(inPlay)
      setPhase(inPlay.length === 0 ? 'empty' : 'ready')
      await registerPhrases(store, phrases).catch(() => {})
    })()
    return () => {
      live = false
      audioRef.current?.dispose()
    }
  }, [store, lang])

  const play = (line: ProofTurnResult) => {
    if (!line.audio_mp3) return
    audioRef.current?.dispose()
    const audio = new PhraseAudio(() => Promise.resolve(line.audio_mp3))
    audioRef.current = audio
    audio.unlock()
    // Autoplay can be refused after a wait; the Hear it button then plays from a tap.
    void audio.playSpan(null, 1).catch(() => {})
  }

  const finish = async (turns: ScoredTurn[]) => {
    const now = new Date()
    const proof: ProofRecord = {
      lang,
      week_start: weekStart(now),
      scenario,
      turns,
      score: proofScore(turns),
      retest_at: retestAt(now),
      created_at: now.toISOString(),
    }
    setResult(proof)
    setSaveState('saving')
    setPhase('done')
    try {
      await store.addProof(proof)
      setSaveState('saved')
      onSaved(proof)
    } catch {
      setSaveState('failed')
      setError({ message: 'The proof could not be saved. Your score is shown below.', cap: false })
    }
  }

  const callTurn = async (heard: string) => {
    const reply = heard.slice(0, PROOF_MAX_TEXT_CHARS)
    setBusy(true)
    setError(null)
    setPending(reply)
    try {
      const out = await proofTurn(
        {
          scenario,
          lang,
          turns: lines,
          reply,
          parts: words.map((w) => ({ id: w.id, surface: w.surface })),
        },
        { anonymous },
      )
      const nextLines: ProofLine[] = [
        ...lines,
        ...(reply ? [{ who: 'learner' as const, text: reply }] : []),
        { who: 'partner', text: out.line },
      ]
      setLines(nextLines)
      setCurrent(out)
      setPending('')
      setPhase('running')
      play(out)
      let turns = scored
      if (reply) {
        const byId = new Map(words.map((w) => [w.id, w]))
        const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
        const used = pick(out.used)
        const missed = pick(out.missed)
        const match = turnMatch(out.used, out.missed)
        turns = [...scored, { who: 'learner', text: reply, match, missed: out.missed }]
        setScored(turns)
        // Saved at once, so a closed tab loses nothing.
        void recordProofTurn(store, { lang, used, missed, matchPercent: match }).catch(() => {})
      }
      if (out.final) await finish(turns)
    } catch (err) {
      setError({
        message: errorMessage(err),
        cap: err instanceof ApiRequestError && err.code.startsWith('cap_'),
      })
    } finally {
      setBusy(false)
    }
  }

  const reply = () => {
    setError(null)
    start({
      onFinal: (text) => {
        const heard = transcriptOutcome(text)
        setRec('idle')
        if (!heard.text) {
          setError({ message: heard.error || NO_SPEECH_MESSAGE, cap: false })
          return
        }
        void callTurn(heard.text)
      },
      onError: (err) => {
        setError({ message: errorMessage(err), cap: false })
        setTyping(true)
      },
    })
  }

  const sendTyped = () => {
    const text = typed.trim()
    if (!text || busy) return
    setTyped('')
    void callTurn(text)
  }

  const learnerTurns = scored.length
  const recording = rec === 'recording'
  const waiting = busy || (rec !== 'idle' && !recording)
  let status = ''
  if (recording) status = `Listening · ${secondsLeft}s left`
  else if (busy) status = 'Your partner is replying'
  else if (rec !== 'idle') status = 'Checking'

  return (
    <section className="card proof" aria-label="Proof">
      <h2>Proof: {scenario}</h2>
      {phase === 'loading' && <p className="muted">Loading your phrases.</p>}
      {phase === 'empty' && (
        <p className="muted">
          A proof uses your own phrases. Open a phrase on Try it or translate a sentence first, then
          come back.
        </p>
      )}
      {(phase === 'ready' || phase === 'running') && (
        <>
          <p className="muted small">
            A short conversation of {PROOF_LEARNER_TURNS * 2} turns in {l.label}, using words from
            your phrases. Each of your replies is scored and saved as it ends; the recording is not
            kept.
          </p>
          <ol className="proof-lines">
            {lines.map((line, i) => (
              <li key={i} className={line.who === 'partner' ? 'partner' : 'learner'}>
                <span className="lbl">{line.who === 'partner' ? 'Partner' : 'You'}</span>
                <span lang={l.bcp47}>{line.text}</span>
              </li>
            ))}
          </ol>
          <ProofControls
            ready={phase === 'ready'}
            busy={busy}
            recording={recording}
            waiting={waiting}
            canReply={scored.length < PROOF_LEARNER_TURNS}
            canHear={Boolean(current?.audio_mp3)}
            typing={typing}
            typed={typed}
            status={status}
            partial={partial}
            lang={l.bcp47}
            label={l.label}
            onStart={() => void callTurn('')}
            onReply={recording ? stop : reply}
            onToggleTyping={() => setTyping((t) => !t)}
            onType={setTyped}
            onSend={sendTyped}
            onHear={() => current && play(current)}
          />
          <p className="muted small">
            Turn {Math.min(lines.length + 1, PROOF_LEARNER_TURNS * 2)} of {PROOF_LEARNER_TURNS * 2}
            {learnerTurns > 0 ? ` · ${learnerTurns} of ${PROOF_LEARNER_TURNS} replies scored` : ''}
          </p>
        </>
      )}
      {phase === 'done' && result && (
        <ProofResult proof={result} lines={lines} lang={lang} saveState={saveState} />
      )}
      {error && (
        <Notice
          kind="error"
          onRetry={pending && !error.cap ? () => void callTurn(pending) : undefined}
        >
          {error.message}
        </Notice>
      )}
      {error?.cap && anonymous && <SignUpPrompt onSignUp={onSignUp} />}
      <button className="btn" onClick={onClose}>
        {phase === 'done' ? 'Close' : 'Leave the proof'}
      </button>
    </section>
  )
}

function ProofResult({
  proof,
  lines,
  lang,
  saveState,
}: {
  proof: ProofRecord
  lines: ProofLine[]
  lang: LangCode
  saveState: SaveState
}) {
  return (
    <div className="heard">
      <p className="proof-score">
        Proof score: <strong>{proof.score}%</strong>
      </p>
      <p>
        {saveState === 'saved' &&
          `Saved. These phrases are set to retest on ${formatDay(proof.retest_at)}, a week from now.`}
        {saveState === 'saving' && 'Saving your proof.'}
        {saveState === 'failed' && 'Not saved. Your score is shown below.'}
      </p>
      <ol className="proof-lines">
        {lines.map((line, i) => (
          <li key={i} className={line.who === 'partner' ? 'partner' : 'learner'}>
            <span className="lbl">{line.who === 'partner' ? 'Partner' : 'You'}</span>
            <span lang={LANGUAGES[lang].bcp47}>{line.text}</span>
          </li>
        ))}
      </ol>
      <p className="muted small">
        The score is the share of your phrase words that your replies used, as judged from what the
        speech engine heard. It is not a pronunciation grade.
      </p>
    </div>
  )
}

function ProofControls(props: {
  ready: boolean
  busy: boolean
  recording: boolean
  waiting: boolean
  canReply: boolean
  canHear: boolean
  typing: boolean
  typed: string
  status: string
  partial: string
  lang: string
  label: string
  onStart: () => void
  onReply: () => void
  onToggleTyping: () => void
  onType: (text: string) => void
  onSend: () => void
  onHear: () => void
}) {
  const { ready, busy, recording, waiting, typing, typed } = props
  return (
    <>
      <div className="row">
        {ready ? (
          <button className="btn primary" disabled={busy} onClick={props.onStart}>
            Start the conversation
          </button>
        ) : (
          <>
            {!typing && (
              <button
                className="btn primary"
                disabled={waiting || !props.canReply}
                onClick={props.onReply}
              >
                {recording ? 'Stop' : 'Say your reply'}
              </button>
            )}
            <button
              className="btn small"
              aria-pressed={typing}
              disabled={waiting || recording}
              onClick={props.onToggleTyping}
            >
              {typing ? 'Say it aloud' : 'Type it instead'}
            </button>
            <button className="btn small" disabled={!props.canHear} onClick={props.onHear}>
              Hear it again
            </button>
          </>
        )}
      </div>
      {typing && !ready && (
        <div className="slot-row">
          <div className="slot">
            <textarea
              aria-label={`Type your reply in ${props.label}`}
              lang={props.lang}
              value={typed}
              maxLength={MAX_ENGLISH_CHARS}
              placeholder={`Type it in ${props.label}`}
              onChange={(e) => props.onType(e.target.value)}
            />
          </div>
          <button
            className="btn primary"
            disabled={waiting || !props.canReply || !typed.trim()}
            onClick={props.onSend}
          >
            Send
          </button>
        </div>
      )}
      <StatusLine>{props.status}</StatusLine>
      <p className="muted small proof-heard" lang={props.lang}>
        {recording ? props.partial : ''}
      </p>
    </>
  )
}
