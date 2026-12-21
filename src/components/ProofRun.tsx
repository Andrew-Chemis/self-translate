import { useEffect, useMemo, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { partsOfPhrase, type Part } from '../../shared/parts.ts'
import {
  PROOF_LEARNER_TURNS,
  PROOF_MAX_PARTS,
  PROOF_MAX_TEXT_CHARS,
  pickScenario,
  proofScore,
  retestAt,
  turnMatch,
  weekStart,
  type ProofLine,
  type ProofTurnResult,
  type Scenario,
  type ScoredTurn,
  type TurnSource,
} from '../../shared/proof.ts'
import { phraseBank } from '../../shared/wordBank.ts'
import { ApiRequestError, proofTurn } from '../lib/api.ts'
import { PhraseAudio } from '../lib/audio.ts'
import { errorMessage } from '../lib/errors.ts'
import { learnStore, recordProofTurn, registerPhrases } from '../lib/learn.ts'
import type { DeckPhrase, ProofRecord } from '../lib/learnTypes.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../lib/phrases.ts'
import { RecorderError } from '../lib/recorder.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { useTranscribe } from '../lib/useTranscribe.ts'
import {
  PartnerLine,
  PhrasesStrip,
  ProofControls,
  ProofLog,
  ProofResult,
  comparison,
  isCapped,
} from './ProofParts.tsx'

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
type ProofError = { message: string; cap: boolean } | null

/** Whether there is no microphone to ask for, or the browser already holds a refusal. */
function useNoMicrophone() {
  const [noMic, setNoMic] = useState(() => !navigator.mediaDevices?.getUserMedia)
  useEffect(() => {
    let live = true
    void navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (live && status.state === 'denied') setNoMic(true)
      })
      // A browser that cannot say is taken to have one.
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return [noMic, setNoMic] as const
}

/** Words judged in one reply, as the parts the model named. */
function judged(words: readonly Part[], out: ProofTurnResult) {
  const byId = new Map(words.map((w) => [w.id, w]))
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  return { used: pick(out.used), missed: pick(out.missed) }
}

/**
 * The weekly proof: a short role-play with an AI partner who uses the learner's own phrases. Each
 * learner turn is scored and saved the moment it ends; the finished proof keeps scores and text,
 * never the recording, and sets a retest a week out. One proof counts each week; later tries are
 * practice.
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
  const { script } = usePrefs()
  const store = learnStore(anonymous)
  const [phase, setPhase] = useState<Phase>('loading')
  const [phrases, setPhrases] = useState<DeckPhrase[]>([])
  const [words, setWords] = useState<Part[]>([])
  const [scenario, setScenario] = useState<Scenario | null>(null)
  const [recent, setRecent] = useState<ProofRecord[]>([])
  const [lines, setLines] = useState<ProofLine[]>([])
  const [scored, setScored] = useState<ScoredTurn[]>([])
  const [current, setCurrent] = useState<ProofTurnResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProofError>(null)
  const [pending, setPending] = useState('')
  const [typing, setTyping] = useState(false)
  const [noMic, setNoMic] = useNoMicrophone()
  const [typed, setTyped] = useState('')
  const built = useRef(false)
  const pendingSource = useRef<TurnSource>('voice')
  const [sent, setSent] = useState(0)
  const [showEnglish, setShowEnglish] = useState(false)
  const [result, setResult] = useState<ProofRecord | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saving')
  const audioRef = useRef<PhraseAudio | null>(null)
  const open = useRef(true)
  const heading = useRef<HTMLHeadingElement | null>(null)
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
    open.current = true
    void (async () => {
      const [found, proofs] = await Promise.all([
        store.recentPhrases(lang, 6).catch(() => []),
        store.recentProofs(lang, 16).catch(() => []),
      ])
      if (!live) return
      const inPlay = wordsInPlay(found)
      setPhrases(found)
      setWords(inPlay)
      setRecent(proofs)
      setScenario(
        pickScenario(
          found.map((p) => p.english),
          new Date(),
        ),
      )
      setPhase(inPlay.length === 0 ? 'empty' : 'ready')
      heading.current?.focus({ preventScroll: true })
      await registerPhrases(store, found).catch(() => {})
    })()
    return () => {
      live = false
      open.current = false
      audioRef.current?.dispose()
    }
  }, [store, lang])

  const bank = useMemo(
    () =>
      phraseBank(
        lang,
        phrases.map((p) => p.translation.gloss),
        scenario ?? lang,
      ),
    [lang, phrases, scenario],
  )
  const [opened] = useState(() => new Date())
  const { previous, practice } = useMemo(
    () => comparison(recent, weekStart(opened)),
    [recent, opened],
  )

  const play = (line: ProofTurnResult) => {
    // The reply can arrive after the learner left the proof; it is saved, not spoken.
    if (!line.audio_mp3 || !open.current) return
    audioRef.current?.dispose()
    const audio = new PhraseAudio(() => Promise.resolve(line.audio_mp3))
    audioRef.current = audio
    audio.unlock()
    // Autoplay can be refused after a wait; the Hear it again button then plays from a tap.
    void audio.playSpan(null, 1).catch(() => {})
  }

  const finish = async (turns: ScoredTurn[]) => {
    const now = new Date()
    const proof: ProofRecord = {
      lang,
      week_start: weekStart(now),
      scenario: scenario ?? '',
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
      setError({ message: 'The proof could not be saved. Your result is shown below.', cap: false })
    }
  }

  const callTurn = async (heard: string, source: TurnSource) => {
    pendingSource.current = source
    const reply = heard.slice(0, PROOF_MAX_TEXT_CHARS)
    setBusy(true)
    setError(null)
    setPending(reply)
    try {
      const out = await proofTurn(
        {
          scenario: scenario as Scenario,
          lang,
          turns: lines,
          reply,
          parts: words.map((w) => ({ id: w.id, surface: w.surface })),
        },
        { anonymous },
      )
      setLines([
        ...lines,
        ...(reply ? [{ who: 'learner' as const, text: reply }] : []),
        { who: 'partner', text: out.line },
      ])
      setCurrent(out)
      setPending('')
      setPhase('running')
      play(out)
      let turns = scored
      if (reply) {
        const { used, missed } = judged(words, out)
        const match = turnMatch(out.used, out.missed)
        turns = [
          ...scored,
          { who: 'learner', text: reply, source, match, used: out.used, missed: out.missed },
        ]
        setScored(turns)
        // Saved at once, so a closed tab loses nothing.
        void recordProofTurn(store, { lang, used, missed, matchPercent: match, source }).catch(
          () => {},
        )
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
        void callTurn(heard.text, 'voice')
      },
      onError: (err) => {
        setError({ message: errorMessage(err), cap: false })
        setTyping(true)
        if (err instanceof RecorderError && err.code.startsWith('mic_')) setNoMic(true)
      },
    })
  }

  const sendTyped = () => {
    const text = typed.trim()
    if (!text || busy) return
    setTyped('')
    setSent((n) => n + 1)
    void callTurn(text, built.current ? 'assembled' : 'typed')
    built.current = false
  }

  const recording = rec === 'recording'
  const waiting = busy || (rec !== 'idle' && !recording)
  let status = ''
  if (recording) status = `Listening · ${secondsLeft}s left`
  else if (busy) status = 'Your partner is replying'
  else if (rec !== 'idle') status = 'Checking'
  const total = PROOF_LEARNER_TURNS * 2
  const turnText =
    phase === 'running' ? `Turn ${Math.max(1, Math.min(lines.length, total))} of ${total}` : ''

  return (
    <section className="card proof" aria-label="Proof">
      <div className="proof-head">
        <h2 ref={heading} tabIndex={-1}>
          Proof{scenario ? `: ${scenario}` : ''}
        </h2>
        <p className="proof-turn muted small">{turnText}</p>
      </div>
      {phase === 'loading' && <p className="muted">Loading your phrases.</p>}
      {phase === 'empty' && (
        <p className="muted">
          A proof uses your own phrases. Open a sample or say a sentence on Speak first, then come
          back.
        </p>
      )}
      {(phase === 'ready' || phase === 'running') && (
        <>
          <p className="muted small">
            A short conversation with an AI partner, {total} turns in {l.label}, using words from
            your own phrases. It counts how many of your words you used, so you can see your
            progress. Each reply is saved as it ends; the recording is not kept. One proof counts
            each week; extra tries are practice.
          </p>
          <ProofControls
            ready={phase === 'ready'}
            busy={busy}
            recording={recording}
            waiting={waiting}
            canReply={scored.length < PROOF_LEARNER_TURNS}
            typing={typing}
            typed={typed}
            status={status}
            partial={partial}
            lang={l.bcp47}
            label={l.label}
            script={script}
            hasReadings={l.hasReadings}
            bank={bank}
            glue={lang === 'ja' ? '' : ' '}
            noMic={noMic}
            bankKey={sent}
            error={error}
            anonymous={anonymous}
            onRetry={
              pending && !error?.cap
                ? () => void callTurn(pending, pendingSource.current)
                : undefined
            }
            onSignUp={onSignUp}
            onStart={() => void callTurn('', 'voice')}
            onReply={recording ? stop : reply}
            onToggleTyping={() => setTyping((t) => !t)}
            onType={(text) => {
              built.current = false
              setTyped(text)
            }}
            onBuild={(text) => {
              built.current = true
              setTyped(text)
            }}
            onSend={sendTyped}
          />
          <PartnerLine
            line={current}
            lang={lang}
            script={script}
            showEnglish={showEnglish}
            onToggleEnglish={() => setShowEnglish((s) => !s)}
            onHear={() => current && play(current)}
            hidden={!current && isCapped(error, anonymous)}
          />
          <PhrasesStrip
            phrases={phrases}
            lang={lang}
            script={script}
            disabled={phase === 'ready' || waiting || scored.length >= PROOF_LEARNER_TURNS}
            onPick={(text) => {
              setTyping(true)
              built.current = true
              setTyped(text)
            }}
          />
          <ProofLog lines={lines} scored={scored} words={words} lang={lang} />
          <p className="muted small">
            {scored.length > 0 ? `${scored.length} of ${PROOF_LEARNER_TURNS} replies judged` : ''}
          </p>
        </>
      )}
      {phase === 'done' && result && (
        <>
          <ProofResult
            proof={result}
            previous={previous}
            practice={practice}
            saveState={saveState}
            lines={lines}
            scored={scored}
            words={words}
            lang={lang}
          />
          {error && <p className="error">{error.message}</p>}
        </>
      )}
      <button className="btn" onClick={onClose}>
        {phase === 'done' ? 'Close' : 'Leave the proof'}
      </button>
    </section>
  )
}
