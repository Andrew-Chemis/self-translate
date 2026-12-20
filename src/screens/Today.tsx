import { useCallback, useEffect, useRef, useState } from 'react'
import { formatDay, localDay, startOfDay } from '../../shared/dates.ts'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { missedSounds } from '../../shared/sounds.ts'
import { countedProofs, isTypedProof, weekStart, wordsUsed } from '../../shared/proof.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { WeekDots } from '../components/WeekDots.tsx'
import { ProofRun } from '../components/ProofRun.tsx'
import { SoundDrill } from '../components/SoundDrill.tsx'
import { StatusLine } from '../components/StatusLine.tsx'
import type { PhraseRow } from '../../shared/types.ts'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import {
  describePartId,
  sessionFeedback,
  soundsTally,
  streakOf,
  type Feedback,
  type PartsTally,
} from '../lib/companion.ts'
import type { DueCount } from '../lib/dueCount.ts'
import {
  learnStore,
  planSession,
  recordDrill,
  saveProgress,
  startSession,
  type PlanItem,
} from '../lib/learn.ts'
import type { ProofRecord, SessionRecord } from '../lib/learnTypes.ts'
import { TodayLinkProvider } from '../lib/nav.tsx'
import { listPhrases } from '../lib/phrases.ts'
import { sortByDue, weekDots } from '../lib/review.ts'
import { playInMode } from '../lib/speed.ts'
import { PracticeSession } from './PracticeSession.tsx'

type Stage = 'loading' | 'ready' | 'running' | 'finished'
type NextDue = { partId: string; at: string } | null

function proofHeadline(proof: ProofRecord): string {
  const counts = wordsUsed(proof.turns)
  const text = counts
    ? `${proof.score}%, ${counts.used} of ${counts.total} words used`
    : `${proof.score}% of words used`
  return isTypedProof(proof.turns) ? `typed proof, ${text}` : text
}

/** Saved sentences one session reviews. */
const SAVED_PER_SESSION = 10
/** Enough recent proofs to find the one that counted in each of the last weeks. */
const PROOFS_LOADED = 16
const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Why an item is in the session, in words the learner can check against what they did. */
function whyText(item: PlanItem): string {
  const from = `"${item.phrase.english}"`
  if (item.kind === 'phrase') return `A phrase holding a sound that is due, from ${from}.`
  const { lapses } = item.state
  if (lapses > 0) return `Not heard ${plural(lapses, 'time')}, last in ${from}.`
  return `New in ${from}; this is its first review.`
}

/** About 90 seconds a part and 2 minutes a phrase. */
function minutesFor(items: readonly PlanItem[]): number {
  const seconds = items.reduce((sum, i) => sum + (i.kind === 'part' ? 90 : 120), 0)
  return Math.max(1, Math.round(seconds / 60))
}

/** One due part, reviewed on the word that holds it: hear it slowly, say it, rated at once. */
function PartReview({
  item,
  anonymous,
  onRated,
  onNext,
}: {
  item: Extract<PlanItem, { kind: 'part' }>
  anonymous: boolean
  onRated: (nextDue: NextDue) => void
  onNext: () => void
}) {
  const { part, phrase, wordIndex } = item
  const store = learnStore(anonymous)
  const entry = phrase.translation.gloss[wordIndex]
  const audio = useRef<PhraseAudio | null>(null)
  const [error, setError] = useState('')

  useEffect(
    () => () => {
      audio.current?.dispose()
      audio.current = null
    },
    [],
  )
  if (!entry) return null

  const isHeard =
    part.kind === 'sound'
      ? undefined
      : (text: string) =>
          missedSounds(part.lang, { natural: entry.word, gloss: [entry] }, text).length === 0
  const playWord = (speed: 'slow' | 'normal') => {
    const player = (audio.current ??= new PhraseAudio(phrase.getAudio))
    player.unlock()
    const span = phrase.timings?.words[wordIndex]
    setError('')
    playInMode(player, speed, span ? { span, kind: 'words' } : null).catch((err: unknown) =>
      setError(audioErrorMessage(err)),
    )
  }

  return (
    <div className="today-item">
      <p className="muted small">{whyText(item)}</p>
      <SoundDrill
        key={part.id}
        lang={part.lang}
        entry={entry}
        unit={part.surface}
        isHeard={isHeard}
        anonymous={anonymous}
        tries={1}
        backLabel="Next item"
        onPlayWord={playWord}
        onResult={(heard, _n, last, typed) => {
          if (!last) return
          void recordDrill(store, {
            lang: part.lang,
            phraseKey: phrase.key,
            translation: phrase.translation,
            part,
            heard,
            mode: 'review',
            typed,
          })
            .then((r) => onRated(r.nextDue))
            .catch(() => onRated(null))
        }}
        onBack={onNext}
      />
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  )
}

function RunningStep({
  item,
  index,
  steps,
  saved,
  anonymous,
  onRated,
  onNext,
}: {
  item: PlanItem | undefined
  index: number
  steps: number
  saved: PhraseRow[]
  anonymous: boolean
  onRated: (nextDue: NextDue) => void
  onNext: () => void
}) {
  return (
    <TodayLinkProvider value={null}>
      <p className="muted small">{item ? `Item ${index + 1} of ${steps}` : ''}</p>
      {item?.kind === 'part' && (
        <PartReview
          key={`${index}:${item.part.id}`}
          item={item}
          anonymous={anonymous}
          onRated={onRated}
          onNext={onNext}
        />
      )}
      {item?.kind === 'phrase' && (
        <>
          <p className="muted small">{whyText(item)}</p>
          <PhraseSession
            key={`${index}:${item.phrase.key}`}
            english={item.phrase.english}
            targetLang={item.phrase.lang}
            translation={item.phrase.translation}
            timings={item.phrase.timings}
            getAudio={item.phrase.getAudio}
            anonymous={anonymous}
            {...(anonymous ? { learnKey: item.phrase.key } : { practiceId: item.phrase.key })}
          />
          <button className="btn" onClick={onNext}>
            Next item
          </button>
        </>
      )}
      {!item && saved.length > 0 && (
        <PracticeSession
          phrases={saved}
          onUpdated={() => {}}
          onClose={onNext}
          closeLabel="Back to Today"
          counterLabel="Saved sentence"
        />
      )}
    </TodayLinkProvider>
  )
}

/** The count from the plan itself, for the moment before the app's count arrives. */
function derivedDue(plan: readonly PlanItem[], saved: readonly PhraseRow[]): DueCount {
  const parts = plan.filter((i) => i.kind === 'part').length
  return { parts, phrases: saved.length, total: parts + saved.length }
}

function planSentence(count: DueCount, { saved }: Loaded, plan: readonly PlanItem[]): string {
  if (count.total === 0) return 'Nothing is due right now.'
  const parts = [
    count.parts > 0 && plural(count.parts, 'sound or word'),
    count.phrases > 0 && plural(count.phrases, 'saved sentence'),
  ].filter(Boolean)
  const minutes = plural(minutesFor(plan) + (saved.length > 0 ? 3 : 0), 'minute')
  return `${count.total} due: ${parts.join(' and ')}. Today's session takes the most urgent, about ${minutes}.`
}

function tallyText(t: PartsTally): string {
  if (t.total === 0) return 'No sounds yet. Say a phrase and the sounds it holds are counted here.'
  return `${plural(t.total, 'sound')}: ${t.steady} steady, ${t.learning} learning, ${t.notHeard} not heard yet.`
}

/** The summary of a finished session: one labelled line each, with the proof one tap away. */
function Summary({ feedback, onProof }: { feedback: Feedback; onProof: () => void }) {
  return (
    <div className="heard">
      <p>
        <strong>Done for today.</strong> Come back tomorrow to keep the streak.
      </p>
      <ul className="feedback">
        <li>
          <strong>Improved:</strong> {feedback.improved}
        </li>
        <li>
          <strong>Not heard yet:</strong> {feedback.fails}
        </li>
        <li>
          <strong>Next:</strong>{' '}
          {feedback.proofNext ? (
            <button className="btn" onClick={onProof}>
              Take the proof
            </button>
          ) : (
            feedback.next
          )}
        </li>
      </ul>
    </div>
  )
}

interface Loaded {
  saved: PhraseRow[]
  tally: PartsTally
  days: boolean[]
}

const EMPTY: Loaded = {
  saved: [],
  tally: { total: 0, steady: 0, learning: 0, notHeard: 0 },
  days: [false, false, false, false, false, false, false],
}

/** The daily session: due sounds, words and saved sentences in one plan, with one streak. */
export function Today({
  lang,
  anonymous,
  onSignUp,
  onTryIt,
  due,
  onSessionEnd,
}: {
  lang: LangCode
  anonymous: boolean
  onSignUp: () => void
  onTryIt: () => void
  /** The count the app already read; null until it arrives. */
  due: DueCount | null
  /** A session finished, so the app reads the count again. */
  onSessionEnd: () => void
}) {
  const store = learnStore(anonymous)
  const [stage, setStage] = useState<Stage>('loading')
  const [plan, setPlan] = useState<PlanItem[]>([])
  const [loaded, setLoaded] = useState<Loaded>(EMPTY)
  const [index, setIndex] = useState(0)
  const [streak, setStreak] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [proof, setProof] = useState<ProofRecord | null>(null)
  const [asOf, setAsOf] = useState(0)
  // A session was already finished when this screen opened, and more is due now: offered as one more round.
  const [again, setAgain] = useState(false)
  const [pageDate] = useState(() => new Date())
  const [proofOpen, setProofOpen] = useState(false)
  const [error, setError] = useState('')
  const session = useRef<SessionRecord | null>(null)
  const startedAt = useRef(0)
  const done = useRef(0)
  const nextDue = useRef<NextDue>(null)
  const label = LANGUAGES[lang].label
  const steps = plan.length + (loaded.saved.length > 0 ? 1 : 0)

  const summarise = useCallback(
    async (latest: ProofRecord | null) => {
      const now = new Date()
      const since = startOfDay(now).toISOString()
      const [attempts, days, every] = await Promise.all([
        store.attempts(since, lang),
        store.finishedDays(),
        store.due(lang, new Date(now.getTime() + TEN_YEARS_MS), 500),
      ])
      const today = localDay(now)
      setFeedback(
        sessionFeedback({
          attempts,
          soundCount: soundsTally(every).total,
          firstSession: days.every((day) => day === today),
          name: describePartId,
          nextDue: nextDue.current,
          proofToDo: !latest || latest.week_start !== weekStart(now),
          now,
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
        const [days, today, latest, items, every, saved] = await Promise.all([
          store.finishedDays(),
          store.session(localDay(now)),
          store.recentProofs(lang, PROOFS_LOADED).then((rows) => countedProofs(rows)[0] ?? null),
          planSession(store, lang, now),
          store.due(lang, new Date(now.getTime() + TEN_YEARS_MS), 500),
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
        setPlan(items)
        setLoaded({ saved, tally: soundsTally(every), days: weekDots(days, now) })
        setAgain(Boolean(today?.finished) && items.length + saved.length > 0)
        setStage(today?.finished ? 'finished' : 'ready')
        if (today?.finished) await summarise(latest)
      } catch {
        if (!live) return
        setError('Could not load your session. Check your connection and try again.')
        setStage('ready')
      }
    })()
    return () => {
      live = false
    }
  }, [store, lang, anonymous, summarise])

  const start = async () => {
    setError('')
    try {
      const now = new Date()
      session.current = await startSession(store, steps, now)
      startedAt.current = now.getTime()
      done.current = session.current.done
      nextDue.current = null
      setAgain(false)
      setIndex(0)
      setStage('running')
    } catch {
      setError('Could not start the session. Try again.')
    }
  }

  const advance = async () => {
    done.current += 1
    const finished = index + 1 >= steps
    const seconds = Math.round((Date.now() - startedAt.current) / 1000)
    try {
      if (session.current) {
        session.current = await saveProgress(store, session.current, {
          done: done.current,
          seconds: (session.current.seconds ?? 0) + seconds,
          finished,
        })
      }
    } catch {
      setError('Your progress could not be saved this time.')
    }
    if (!finished) {
      startedAt.current = Date.now()
      setIndex(index + 1)
      return
    }
    const days = await store.finishedDays().catch(() => [])
    const now = new Date()
    setStreak(streakOf(days, now))
    setLoaded((l) => ({ ...l, days: weekDots(days, now) }))
    await summarise(proof).catch(() => {})
    setStage('finished')
    onSessionEnd()
  }

  const rated = (next: NextDue) => {
    if (next && (!nextDue.current || next.at < nextDue.current.at)) nextDue.current = next
  }

  const openProof = () => {
    setProofOpen(true)
    window.scrollTo?.(0, 0)
  }

  const item = plan[index]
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
  const planText = planSentence(due ?? derivedDue(plan, loaded.saved), loaded, plan)
  const running = stage === 'running'

  return (
    <div>
      <section className="card today">
        <h2>Today in {label}</h2>
        <p className="today-streak">
          <strong>{streak > 0 ? `${streak}-day streak.` : 'Start your streak today.'}</strong>{' '}
          <span className="muted small">
            A day counts when you finish the session, however short.
          </span>
        </p>
        <WeekDots days={loaded.days} today={pageDate} />
        <p className="muted small today-tally">
          {stage === 'loading' ? '' : tallyText(loaded.tally)}
        </p>
        <StatusLine>{stage === 'loading' ? 'Loading your session' : ''}</StatusLine>
        {anonymous && (
          <p className="muted small kept-note">
            Kept on this device.{' '}
            <button className="link" onClick={onSignUp}>
              Sign up to keep it
            </button>
            .
          </p>
        )}
        {stage === 'ready' && (
          <>
            <p className="muted">{planText}</p>
            {steps > 0 ? (
              <button className="btn primary" onClick={() => void start()}>
                Start today&apos;s session
              </button>
            ) : (
              <EmptyState
                title="No sounds are due"
                action={
                  <button className="btn primary" onClick={onTryIt}>
                    Practice a phrase
                  </button>
                }
              >
                Say a phrase and check it. The sounds you miss come back here for review.
              </EmptyState>
            )}
          </>
        )}
        {running && (
          <RunningStep
            item={item}
            index={index}
            steps={steps}
            saved={loaded.saved}
            anonymous={anonymous}
            onRated={rated}
            onNext={() => void advance()}
          />
        )}
        {stage === 'finished' && feedback && <Summary feedback={feedback} onProof={openProof} />}
        {stage === 'finished' && !feedback && (
          <p>
            <strong>Done for today.</strong> Come back tomorrow to keep the streak.
          </p>
        )}
        {stage === 'finished' && again && (
          <p>
            <button className="btn primary" onClick={() => void start()}>
              Review {(due ?? derivedDue(plan, loaded.saved)).total} due now
            </button>
          </p>
        )}
        {error && <Notice kind="error">{error}</Notice>}
      </section>

      {!running && (
        <section className="card proof-card">
          <h2>Weekly proof</h2>
          <p className="muted">
            A short conversation with an AI partner, using your own phrases. It counts how many of
            your words you used and saves that, so you can see your progress. One counts each week;
            extra tries are practice.
          </p>
          <p className="proof-last">
            {proof
              ? `Last proof: ${proofHeadline(proof)} on ${formatDay(proof.created_at)}. Retest ${
                  Date.parse(proof.retest_at) <= asOf
                    ? 'is due now'
                    : `on ${formatDay(proof.retest_at)}`
                }.`
              : 'No proof yet.'}
          </p>
          <button className="btn" onClick={openProof}>
            Take the proof
          </button>
        </section>
      )}
    </div>
  )
}
