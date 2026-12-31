import { useCallback, useEffect, useRef, useState } from 'react'
import { formatDay, localDay, startOfDay } from '../../shared/dates.ts'
import type { LangCode } from '../../shared/languages.ts'
import { countedProofs, isTypedProof, weekStart, wordsUsed } from '../../shared/proof.ts'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { StepHeading } from '../components/StepHeading.tsx'
import { WeekDots } from '../components/WeekDots.tsx'
import { usedWords } from '../components/ProofParts.tsx'
import { ProofRun } from '../components/ProofRun.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import type { PhraseRow } from '../../shared/types.ts'
import { describePartId, sessionFeedback, streakOf, type Feedback } from '../lib/companion.ts'
import { learnStore, planSession, saveProgress, startSession } from '../lib/learn.ts'
import type { DeckPhrase, ProofRecord, SessionRecord } from '../lib/learnTypes.ts'
import { TodayLinkProvider } from '../lib/nav.tsx'
import { listPhrases } from '../lib/phrases.ts'
import { sortByDue, weekDots } from '../lib/review.ts'
import { PracticeSession } from './PracticeSession.tsx'

type Stage = 'loading' | 'failed' | 'ready' | 'running' | 'finished'

function proofHeadline(proof: ProofRecord): string {
  const counts = wordsUsed(proof.turns)
  const text = counts ? `Used ${usedWords(counts)}` : 'Proof taken'
  return isTypedProof(proof.turns) ? `Typed proof. ${text}` : text
}

/** Saved sentences one session reviews. */
const SAVED_PER_SESSION = 10
/** Enough recent proofs to find the one that counted in each of the last weeks. */
const PROOFS_LOADED = 16

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The line under the session button; empty while a session runs. */
function planNote(stage: Stage, steps: number, skipped: boolean): string {
  if (stage === 'loading') return 'Loading your session'
  if (skipped && stage !== 'running')
    return 'You skipped every sentence. They are still here when you want them.'
  if (stage !== 'ready') return ''
  if (steps === 0) return 'Nothing is due yet. Say a sentence and what you miss comes back here.'
  return `${plural(steps, 'sentence')} to say, about ${plural(steps * 2, 'minute')}.`
}

function PlanStep({
  phrase,
  anonymous,
  onAnswered,
  onNext,
}: {
  phrase: DeckPhrase
  anonymous: boolean
  onAnswered: () => void
  onNext: () => void
}) {
  const [checked, setChecked] = useState(false)
  return (
    <>
      <PhraseSession
        english={phrase.english}
        targetLang={phrase.lang}
        translation={phrase.translation}
        timings={phrase.timings}
        getAudio={phrase.getAudio}
        anonymous={anonymous}
        initialMode="say"
        onSayItGraded={() => {
          setChecked(true)
          onAnswered()
        }}
        {...(anonymous ? { learnKey: phrase.key } : { practiceId: phrase.key })}
      />
      <button className={checked ? 'btn primary wide' : 'btn wide'} onClick={onNext}>
        {checked ? 'Next sentence' : 'Skip'}
      </button>
    </>
  )
}

function Summary({ feedback, due }: { feedback: Feedback | null; due: boolean }) {
  return (
    <div className="heard">
      <StepHeading>{due ? 'Ready to try again' : 'Done for today'}</StepHeading>
      {!due && <p>Come back tomorrow to keep the streak.</p>}
      {feedback && (
        <ul className="feedback">
          {feedback.practiced && (
            <li>
              <strong>Practiced today:</strong> {feedback.practiced}
            </li>
          )}
          {feedback.learn && (
            <li>
              <strong>Still to learn:</strong> {feedback.learn}
            </li>
          )}
          <li>
            <strong>Next:</strong> {feedback.next}
          </li>
        </ul>
      )}
    </div>
  )
}

interface Loaded {
  saved: PhraseRow[]
  /** The learner has finished a session or a first try; until then there is no streak or proof to show. */
  started: boolean
  days: boolean[]
}

const EMPTY: Loaded = {
  saved: [],
  started: false,
  days: [false, false, false, false, false, false, false],
}

/** The week and the streak, once there is one to keep. */
function Streak({ loaded, streak, today }: { loaded: Loaded; streak: number; today: Date }) {
  if (!loaded.started) return null
  return (
    <>
      <WeekDots days={loaded.days} today={today} />
      <p className="today-streak">
        <strong>{streak > 0 ? `${streak}-day streak.` : 'Start a new streak today.'}</strong>
      </p>
    </>
  )
}

/** The daily session: the learner's own sentences that hold due words, then the saved ones due. */
export function Today({
  lang,
  anonymous,
  onSignUp,
  onSpeak,
  onSessionEnd,
}: {
  lang: LangCode
  anonymous: boolean
  onSignUp: () => void
  /** Opens the Speak screen, where a sentence is said. */
  onSpeak: () => void
  /** A session finished, so the app reads the count again. */
  onSessionEnd: () => void
}) {
  const store = learnStore(anonymous)
  const [stage, setStage] = useState<Stage>('loading')
  const [plan, setPlan] = useState<DeckPhrase[]>([])
  const [loaded, setLoaded] = useState<Loaded>(EMPTY)
  const [index, setIndex] = useState(0)
  const [streak, setStreak] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [proof, setProof] = useState<ProofRecord | null>(null)
  const [asOf, setAsOf] = useState(0)
  const [pageDate] = useState(() => new Date())
  const [proofOpen, setProofOpen] = useState(false)
  const [error, setError] = useState('')
  const [loads, setLoads] = useState(0)
  const session = useRef<SessionRecord | null>(null)
  const startedAt = useRef(0)
  const done = useRef(0)
  const answered = useRef(false)
  const [skipped, setSkipped] = useState(false)
  // Skipping to the end removes the button that had focus.
  const startButton = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (skipped) startButton.current?.focus()
  }, [skipped])
  const steps = plan.length + loaded.saved.length

  const summarise = useCallback(
    async (latest: ProofRecord | null) => {
      const now = new Date()
      const since = startOfDay(now).toISOString()
      const attempts = await store.attempts(since, lang)
      setFeedback(
        sessionFeedback({
          attempts,
          name: describePartId,
          proofToDo: !latest || latest.week_start !== weekStart(now),
        }),
      )
    },
    [store, lang],
  )

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const now = new Date()
        const [days, today, latest, items, saved] = await Promise.all([
          store.finishedDays(),
          store.session(localDay(now)),
          store.recentProofs(lang, PROOFS_LOADED).then((rows) => countedProofs(rows)[0] ?? null),
          planSession(store, lang, now),
          anonymous
            ? Promise.resolve([] as PhraseRow[])
            : listPhrases({
                offset: 0,
                limit: SAVED_PER_SESSION,
                practiceAgainOnly: false,
                lang,
                dueAt: now.toISOString(),
              }).then((page) => sortByDue(page.rows)),
        ])
        if (!live) return
        setStreak(streakOf(days, now))
        setProof(latest)
        setAsOf(now.getTime())
        setPlan(items.filter((i) => !saved.some((row) => row.id === i.key)))
        setLoaded({ saved, started: days.length > 0, days: weekDots(days, now) })
        setStage(today?.finished ? 'finished' : 'ready')
        if (today?.finished) await summarise(latest)
      } catch {
        if (!live) return
        setError('Could not load your session. Check your connection and try again.')
        setStage('failed')
      }
    })()
    return () => {
      live = false
    }
    // A retry raises `loads` to run this again.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [store, lang, anonymous, summarise, loads])

  const reload = () => {
    setError('')
    setStage('loading')
    setLoads((n) => n + 1)
  }

  const start = async () => {
    setError('')
    try {
      const now = new Date()
      session.current = await startSession(store, steps, now)
      startedAt.current = now.getTime()
      done.current = session.current.done
      answered.current = false
      setSkipped(false)
      setIndex(0)
      setStage('running')
    } catch {
      setError('Could not start the session. Try again.')
    }
  }

  const advance = async (by = 1) => {
    done.current += by
    if (index + by < steps) {
      setIndex(index + by)
      return
    }
    if (!answered.current) {
      setSkipped(true)
      setStage(session.current?.finished ? 'finished' : 'ready')
      return
    }
    try {
      if (session.current)
        session.current = await saveProgress(store, session.current, {
          done: done.current,
          seconds:
            (session.current.seconds ?? 0) + Math.round((Date.now() - startedAt.current) / 1000),
          finished: true,
        })
    } catch {
      setError('Your progress could not be saved this time.')
    }
    onSessionEnd()
    reload()
  }

  const openProof = () => {
    setProofOpen(true)
    window.scrollTo?.(0, 0)
  }

  const phrase = plan[index]
  if (proofOpen) {
    return (
      <ProofRun
        lang={lang}
        anonymous={anonymous}
        onSignUp={onSignUp}
        onClose={() => setProofOpen(false)}
        onSaved={(saved) => {
          setProof((last) => countedProofs(last ? [last, saved] : [saved])[0] ?? saved)
          setAsOf(Date.now())
        }}
      />
    )
  }
  const running = stage === 'running'
  const nothingDue = stage === 'ready' && steps === 0
  const note = planNote(stage, steps, skipped)

  return (
    <div className={running ? undefined : 'today-home'}>
      <section className="card today">
        <h2>Today</h2>
        <Streak loaded={loaded} streak={streak} today={pageDate} />
        {stage === 'loading' && <Skeleton lines={3} />}
        {stage === 'ready' && (
          <button
            ref={startButton}
            className="btn primary wide"
            onClick={nothingDue ? onSpeak : () => void start()}
          >
            {nothingDue ? 'Say a sentence' : "Start today's session"}
          </button>
        )}
        <output className="muted today-plan" aria-live="polite">
          {note}
        </output>
        {running && (
          <TodayLinkProvider value={null}>
            {phrase ? (
              <>
                <StepHeading key={index}>
                  Sentence {index + 1} of {steps}
                </StepHeading>
                <PlanStep
                  key={phrase.key}
                  phrase={phrase}
                  anonymous={anonymous}
                  onAnswered={() => {
                    answered.current = true
                  }}
                  onNext={() => void advance()}
                />
              </>
            ) : (
              <PracticeSession
                phrases={loaded.saved}
                first={plan.length + 1}
                total={steps}
                onAnswered={() => {
                  answered.current = true
                }}
                onClose={() => void advance(loaded.saved.length)}
              />
            )}
          </TodayLinkProvider>
        )}
        {stage === 'finished' && <Summary feedback={feedback} due={steps > 0} />}
        {stage === 'finished' && steps > 0 && (
          <p>
            <button ref={startButton} className="btn primary wide" onClick={() => void start()}>
              Practice again
            </button>
          </p>
        )}
        {error && (
          <Notice kind="error" onRetry={stage === 'failed' ? reload : undefined}>
            {error}
          </Notice>
        )}
      </section>

      {loaded.started && !running && (
        <section className="card proof-card">
          <div>
            <h2>Weekly proof</h2>
            <p className="muted small proof-status">
              {proof
                ? `${proofHeadline(proof)} on ${formatDay(proof.created_at)}. Retest ${
                    Date.parse(proof.retest_at) <= asOf
                      ? 'is due now'
                      : `on ${formatDay(proof.retest_at)}`
                  }.`
                : 'No proof yet'}
            </p>
          </div>
          <button className="btn" onClick={openProof}>
            Take the proof
          </button>
        </section>
      )}

      {anonymous && !running && (
        <p className="muted small kept-note">
          Your practice is kept on this device.{' '}
          <button className="link" onClick={onSignUp}>
            Sign up
          </button>{' '}
          to save new sentences to an account.
        </p>
      )}
    </div>
  )
}
