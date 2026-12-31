import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  pickPhrases,
  type SamplePhrase,
} from '../../shared/phrases.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { getExample } from '../lib/api.ts'
import { useDemo } from '../lib/useDemo.ts'
import { errorCodeOf, errorMessage } from '../lib/errors.ts'
import { resultTranslation } from '../lib/phrases.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { usePreviews } from '../lib/usePreviews.ts'
import { BackChevron } from '../components/BackChevron.tsx'
import { ExampleRow } from '../components/ExampleRow.tsx'
import { Notice } from '../components/Notice.tsx'
import { BuildDemo, LandingBelow, LandingIntro } from '../components/Landing.tsx'
import { LazyPhraseSession, preloadPhraseSession } from '../components/LazyPhraseSession.tsx'
import { PracticePanel, type Draft } from '../components/PracticePanel.tsx'
import { Segmented } from '../components/Segmented.tsx'
import { SignUpPrompt } from '../components/SignUpPrompt.tsx'
import { Skeleton } from '../components/Skeleton.tsx'

const ProgressLine = lazy(() =>
  import('../components/ProgressLine.tsx').then((m) => ({ default: m.ProgressLine })),
)
const TargetSpeak = lazy(() =>
  import('./TargetSpeak.tsx').then((m) => ({ default: m.TargetSpeak })),
)

/** Which screen is open; the open example's id exists only in the view that shows it. */
type View = { name: 'list' } | { name: 'example'; id: string }

const cache = new Map<string, PhraseResult>()
/** A visitor's practice on a sample is kept on the device; an account keeps the learner's own sentences. */
const sampleTracking = (anonymous: boolean, id: string) =>
  anonymous
    ? { learnKey: id }
    : {
        footer: (
          <p className="muted small">
            Practice on a sample is not saved. Say your own sentence to see it again in Today.
          </p>
        ),
      }

/** One sample phrase, from the server's own cache. */
function ExampleView({
  id,
  targetLang,
  anonymous,
  onSignUp,
  onBack,
}: {
  id: string
  targetLang: LangCode
  anonymous: boolean
  onSignUp: () => void
  onBack: () => void
}) {
  const [results, setResults] = useState<Record<string, PhraseResult>>({})
  const [failure, setFailure] = useState<{ key: string; message: string; code: string } | null>(
    null,
  )
  const inflight = useRef(new Set<string>())
  const key = `${targetLang}:${id}`
  // The server serves examples from its own cache and does not spend the visitor cap.
  const active = results[key] ?? cache.get(key) ?? null
  const failed = failure && failure.key === key ? failure : null
  const loading = !active && !failed
  useEffect(() => {
    if (active || failed) return
    if (inflight.current.has(key)) return
    inflight.current.add(key)
    getExample(id, targetLang)
      .then((result) => {
        if (result.audio_failed) {
          setFailure({
            key,
            message: 'The audio could not be made for this example.',
            code: '',
          })
        } else {
          cache.set(key, result)
          setResults((all) => ({ ...all, [key]: result }))
        }
      })
      .catch((err: unknown) =>
        setFailure({ key, message: errorMessage(err), code: errorCodeOf(err) }),
      )
      .finally(() => inflight.current.delete(key))
  }, [key, id, targetLang, active, failed])

  return (
    <div>
      {!active && (
        <div className="mode-row">
          <BackChevron onBack={onBack} />
        </div>
      )}
      {failed && (
        <Notice
          kind="error"
          {...(failed.code.startsWith('cap_') ? {} : { onRetry: () => setFailure(null) })}
        >
          {failed.message}
        </Notice>
      )}
      {failed?.code === 'cap_example' && <SignUpPrompt onSignUp={onSignUp} />}
      {loading && <Skeleton lines={6} reserve="26rem" />}
      {active && active.target_lang === targetLang && (
        <LazyPhraseSession
          key={active.audio_mp3}
          english={active.english}
          targetLang={active.target_lang}
          translation={resultTranslation(active)}
          timings={active.timings}
          getAudio={() => Promise.resolve(active.audio_mp3)}
          focusOnMount
          anonymous={anonymous}
          {...sampleTracking(anonymous, id)}
          onBack={onBack}
        />
      )}
    </div>
  )
}

/** The sample phrases under the composer. */
function Samples({
  targetLang,
  shown,
  onShow,
  onOpen,
  onSignUp,
}: {
  targetLang: LangCode
  shown: SamplePhrase[]
  onShow: (phrases: SamplePhrase[]) => void
  onOpen: (id: string) => void
  /** Left out where another sign-up prompt already shows. */
  onSignUp?: (() => void) | undefined
}) {
  const { difficulty, setDifficulty, script } = usePrefs()
  const previews = usePreviews(
    shown.map((p) => p.id),
    targetLang,
    script,
  )
  const chooseLevel = (level: (typeof DIFFICULTIES)[number]) => {
    setDifficulty(level)
    onShow(pickPhrases(level))
  }
  return (
    <section className="card samples">
      <p className="plain-label">Or start with a sample</p>
      <Segmented
        label="Difficulty"
        className="levels"
        value={difficulty}
        onSelect={chooseLevel}
        options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
      />
      <ul className="examples">
        {shown.map((phrase) => (
          <li key={phrase.id}>
            <ExampleRow
              english={phrase.english}
              target={previews[phrase.id]?.text ?? ''}
              targetLang={previews[phrase.id]?.lang ?? LANGUAGES[targetLang].bcp47}
              onOpen={() => onOpen(phrase.id)}
            />
          </li>
        ))}
      </ul>
      <div className="row">
        <button
          className="btn small"
          onClick={() =>
            onShow(
              pickPhrases(
                difficulty,
                3,
                shown.map((s) => s.id),
              ),
            )
          }
        >
          Shuffle
        </button>
      </div>
      {onSignUp && <SignUpPrompt onSignUp={onSignUp} />}
    </section>
  )
}

/**
 * The one screen for saying a sentence, for a visitor and a signed-in learner alike: the record
 * button, the typed field and, under them, sample phrases that open a cached example.
 */
export function Speak({
  draftRef,
  targetLang,
  anonymous,
  onToday,
  onSignUp,
  landing = false,
  onStarted,
}: {
  /** The composer's sentence, held by the app across tabs. */
  draftRef: React.RefObject<Draft>
  targetLang: LangCode
  anonymous: boolean
  onToday: () => void
  onSignUp: () => void
  /** A first visit: the composer sits in the landing page, until `onStarted` says a phrase opened. */
  landing?: boolean
  onStarted: () => void
}) {
  const lang = LANGUAGES[targetLang]
  const { difficulty, direction, setDirection } = usePrefs()
  // A result takes the composer's place, and the direction switch goes with it.
  const [resultOpen, setResultOpen] = useState(false)
  // The three phrases on offer; Shuffle replaces them client side, from the same level.
  const [shown, setShown] = useState(() => pickPhrases(difficulty))
  // The open example is held by id. Its phrase is derived from the language, so switching
  // language loads the same example in the new one instead of dropping it.
  const [view, setView] = useState<View>({ name: 'list' })
  const [micBusy, setMicBusy] = useState(false)
  const demo = useDemo(targetLang, landing, micBusy)
  useEffect(preloadPhraseSession, [])

  const opened = useCallback(
    (open: boolean) => {
      setResultOpen(open)
      if (!open) return
      // The landing page asked for English, so its result stays with the English composer even where
      // an earlier visit left the switch on the other side.
      if (landing) setDirection('english')
      onStarted()
    },
    [landing, setDirection, onStarted],
  )

  const goTo = (next: View) => {
    if (next.name === 'example') onStarted()
    setView(next)
    window.scrollTo?.(0, 0)
  }
  const openSample = (id: string) => goTo({ name: 'example', id })

  if (view.name === 'example') {
    return (
      <ExampleView
        id={view.id}
        anonymous={anonymous}
        targetLang={targetLang}
        onSignUp={onSignUp}
        onBack={() => goTo({ name: 'list' })}
      />
    )
  }

  const samples = ({ capped }: { capped: boolean }) => (
    <Samples
      targetLang={targetLang}
      shown={shown}
      onShow={setShown}
      onOpen={openSample}
      onSignUp={anonymous && !capped ? onSignUp : undefined}
    />
  )
  const landingSections = () => <LandingBelow lang={targetLang} demo={demo} onSample={openSample} />

  const visitorStatus = landing
    ? 'Free. No account, nothing to install.'
    : `No account. Up to ${MAX_RECORD_SECONDS} seconds of speech, or type.`
  const idleStatus = anonymous ? (
    visitorStatus
  ) : (
    <Suspense fallback={null}>
      <ProgressLine key={targetLang} lang={targetLang} onToday={onToday} />
    </Suspense>
  )

  const composer =
    direction === 'target' && !landing ? (
      <Suspense fallback={<Skeleton lines={6} reserve="26rem" />}>
        <TargetSpeak
          key={targetLang}
          targetLang={targetLang}
          anonymous={anonymous}
          idleStatus={idleStatus}
          onSignUp={onSignUp}
          onOpen={opened}
        />
      </Suspense>
    ) : (
      <PracticePanel
        draftRef={draftRef}
        onOpen={opened}
        targetLang={targetLang}
        anonymous={anonymous}
        onSignUp={onSignUp}
        intro={
          landing ? (
            <LandingIntro lang={targetLang} />
          ) : (
            <>
              <h2 className="hero">Your own sentences, in {lang.label}.</h2>
              <p className="speak-line">Say it in English. Hear it, then learn to say it.</p>
            </>
          )
        }
        idleStatus={idleStatus}
        statusClass={anonymous ? 'start' : 'start tall'}
        below={landing ? landingSections : samples}
        onRecord={demo.stop}
        onMicBusy={setMicBusy}
        landing={landing ? <BuildDemo lang={targetLang} demo={demo} /> : undefined}
      />
    )

  return (
    <div>
      {!resultOpen && !landing && (
        <Segmented
          label="Direction"
          className="direction"
          value={direction}
          onSelect={setDirection}
          options={[
            { value: 'english', label: 'Say it in English' },
            { value: 'target', label: `Try it in ${lang.label}` },
          ]}
        />
      )}
      {composer}
    </div>
  )
}
