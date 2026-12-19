import { useCallback, useEffect, useRef, useState } from 'react'
import { localDay, startOfDay } from '../../shared/dates.ts'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { soundsOfWord, soundHeard } from '../../shared/sounds.ts'
import { weekStart } from '../../shared/proof.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { ProofRun } from '../components/ProofRun.tsx'
import { SoundDrill } from '../components/SoundDrill.tsx'
import { StatusLine } from '../components/StatusLine.tsx'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import {
  describePartId,
  formatDay,
  sessionFeedback,
  streakOf,
  type Feedback,
} from '../lib/companion.ts'
import {
  learnStore,
  planSession,
  recordDrill,
  saveProgress,
  startSession,
  type PlanItem,
} from '../lib/learn.ts'
import type { LearnStore, ProofRecord, SessionRecord } from '../lib/learnTypes.ts'
import { playInMode } from '../lib/speed.ts'

type Stage = 'loading' | 'ready' | 'running' | 'finished'
type NextDue = { partId: string; at: string } | null

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** About 90 seconds a part and 2 minutes a phrase. */
function minutesFor(items: readonly PlanItem[]): number {
  const seconds = items.reduce((sum, i) => sum + (i.kind === 'part' ? 90 : 120), 0)
  return Math.max(1, Math.round(seconds / 60))
}

/** One due part, reviewed on the word that holds it: hear it slowly, say it, rated at once. */
function PartReview({
  item,
  store,
  anonymous,
  onRated,
  onNext,
}: {
  item: Extract<PlanItem, { kind: 'part' }>
  store: LearnStore
  anonymous: boolean
  onRated: (heard: boolean, nextDue: NextDue) => void
  onNext: () => void
}) {
  const { part, phrase, wordIndex } = item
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
      : (text: string) => {
          const sounds = soundsOfWord(part.lang, entry)
          return sounds.every((s) => soundHeard(part.lang, entry, s, text))
        }
  const playWord = () => {
    const player = (audio.current ??= new PhraseAudio(phrase.getAudio))
    player.unlock()
    const span = phrase.timings?.words[wordIndex]
    setError('')
    playInMode(player, 'slow', span ? { span, kind: 'words' } : null).catch((err: unknown) =>
      setError(audioErrorMessage(err)),
    )
  }

  return (
    <div className="today-item">
      <p className="muted small">
        From <span lang="en">{phrase.english}</span>
      </p>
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
        onResult={(heard, _n, last) => {
          if (!last) return
          void recordDrill(store, {
            lang: part.lang,
            phraseKey: phrase.key,
            translation: phrase.translation,
            part,
            heard,
            mode: 'review',
          })
            .then((r) => onRated(heard, r.nextDue))
            .catch(() => onRated(heard, null))
        }}
        onBack={onNext}
      />
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  )
}

/** The daily session: due parts that keep failing first, then their phrases, with a streak. */
export function Today({
  lang,
  anonymous,
  onSignUp,
  onTryIt,
}: {
  lang: LangCode
  anonymous: boolean
  onSignUp: () => void
  onTryIt: () => void
}) {
  const store = learnStore(anonymous)
  const [stage, setStage] = useState<Stage>('loading')
  const [plan, setPlan] = useState<PlanItem[]>([])
  const [index, setIndex] = useState(0)
  const [streak, setStreak] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [proof, setProof] = useState<ProofRecord | null>(null)
  const [asOf, setAsOf] = useState(0)
  const [proofOpen, setProofOpen] = useState(false)
  const [error, setError] = useState('')
  const session = useRef<SessionRecord | null>(null)
  const startedAt = useRef(0)
  const done = useRef(0)
  const nextDue = useRef<NextDue>(null)
  const label = LANGUAGES[lang].label

  const summarise = useCallback(
    async (latest: ProofRecord | null) => {
      const now = new Date()
      const since = startOfDay(now).toISOString()
      const attempts = await store.attempts(since, lang)
      setFeedback(
        sessionFeedback({
          attempts,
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
        const [days, today, latest, items] = await Promise.all([
          store.finishedDays(),
          store.session(localDay(now)),
          store.latestProof(lang),
          planSession(store, lang, now),
        ])
        if (!live) return
        setStreak(streakOf(days, now))
        setProof(latest)
        setAsOf(now.getTime())
        setPlan(items)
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
  }, [store, lang, summarise])

  const start = async () => {
    setError('')
    try {
      const now = new Date()
      session.current = await startSession(store, plan.length, now)
      startedAt.current = now.getTime()
      done.current = 0
      nextDue.current = null
      setIndex(0)
      setStage('running')
    } catch {
      setError('Could not start the session. Try again.')
    }
  }

  const advance = async (counted: boolean) => {
    if (counted) done.current += 1
    const finished = index + 1 >= plan.length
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
    setStreak(streakOf(days, new Date()))
    await summarise(proof).catch(() => {})
    setStage('finished')
  }

  const rated = (_heard: boolean, due: NextDue) => {
    if (due && (!nextDue.current || due.at < nextDue.current.at)) nextDue.current = due
  }

  const item = plan[index]
  let planText = `${plural(plan.length, 'item')}, about ${plural(minutesFor(plan), 'minute')}.`
  if (plan.length === 0) planText = 'Nothing is due right now.'

  return (
    <div>
      <section className="card today">
        <h2>Today in {label}</h2>
        <p className="today-streak">
          Streak: <strong>{plural(streak, 'day')}</strong>
          <span className="muted small"> of finished sessions, not how much you practised</span>
        </p>
        <StatusLine>{stage === 'loading' ? 'Loading your session' : ''}</StatusLine>
        {stage === 'ready' && (
          <>
            <p className="muted">{planText}</p>
            {plan.length > 0 ? (
              <button className="btn primary" onClick={() => void start()}>
                Start today&apos;s session
              </button>
            ) : (
              <EmptyState
                title="No sounds are due"
                action={
                  <button className="btn primary" onClick={onTryIt}>
                    Practise a phrase
                  </button>
                }
              >
                Say a phrase and check it. The sounds you miss come back here for review.
              </EmptyState>
            )}
          </>
        )}
        {stage === 'running' && item && (
          <>
            <p className="muted small">
              Item {index + 1} of {plan.length}
            </p>
            {item.kind === 'part' ? (
              <PartReview
                key={`${index}:${item.part.id}`}
                item={item}
                store={store}
                anonymous={anonymous}
                onRated={rated}
                onNext={() => void advance(true)}
              />
            ) : (
              <>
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
                <button className="btn" onClick={() => void advance(true)}>
                  Next item
                </button>
              </>
            )}
          </>
        )}
        {stage === 'finished' && (
          <div className="heard">
            <p>
              <strong>Done for today.</strong> Come back tomorrow to keep the streak.
            </p>
            {feedback && (
              <ul className="feedback">
                <li>{feedback.improved}</li>
                <li>{feedback.fails}</li>
                <li>{feedback.next}</li>
              </ul>
            )}
          </div>
        )}
        {error && <Notice kind="error">{error}</Notice>}
      </section>

      <section className="card proof-card">
        <h2>Weekly proof</h2>
        <p className="muted">
          A short conversation with an AI partner, using your own phrases. It is scored and saved so
          you can see your progress.
        </p>
        <p className="proof-last">
          {proof
            ? `Last proof: ${proof.score}% on ${formatDay(proof.created_at)}. Retest ${
                Date.parse(proof.retest_at) <= asOf
                  ? 'is due now'
                  : `on ${formatDay(proof.retest_at)}`
              }.`
            : 'No proof yet.'}
        </p>
        {!proofOpen && (
          <button className="btn" onClick={() => setProofOpen(true)}>
            Try a proof now
          </button>
        )}
      </section>
      {proofOpen && (
        <ProofRun
          lang={lang}
          anonymous={anonymous}
          onSignUp={onSignUp}
          onClose={() => setProofOpen(false)}
          onSaved={(saved) => {
            setProof(saved)
            setAsOf(Date.now())
          }}
        />
      )}
    </div>
  )
}
