import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_RECORD_SECONDS, type LangCode } from '../../shared/languages.ts'
import { DIFFICULTIES, DIFFICULTY_LABELS, pickPhrases } from '../../shared/phrases.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { getExample, getExamplePreviews } from '../lib/api.ts'
import { errorCodeOf, errorMessage } from '../lib/errors.ts'
import { resultTranslation } from '../lib/phrases.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { scriptLang, type Script } from '../lib/script.ts'
import { BackChevron } from '../components/BackChevron.tsx'
import { ChevronRight } from '../components/Icons.tsx'
import { Notice } from '../components/Notice.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { PracticePanel } from '../components/PracticePanel.tsx'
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
/** Target text of examples the server holds, by `lang:id`; a miss is remembered so it is asked once. */
/** What the server said about one example, and when; a miss is asked again after `MISS_TTL_MS`. */
interface Preview {
  at: number
  text: string | null
  kana?: string
  romaji?: string
}
const previewCache = new Map<string, Preview>()
const MISS_TTL_MS = 30_000

function known(lang: LangCode, id: string): Preview | undefined {
  const hit = previewCache.get(`${lang}:${id}`)
  return hit && (hit.text !== null || Date.now() - hit.at < MISS_TTL_MS) ? hit : undefined
}

/** The target text under each sample row, in the chosen script. A failure leaves the lines empty. */
function usePreviews(
  ids: readonly string[],
  lang: LangCode,
  script: Script,
): Record<string, { text: string; lang: string }> {
  const [, bump] = useState(0)
  const wanted = ids.join(',')
  useEffect(() => {
    const missing = wanted.split(',').filter((id) => !known(lang, id))
    if (missing.length === 0) return
    let current = true
    getExamplePreviews(missing, lang)
      .then(({ previews, readings }) => {
        const at = Date.now()
        for (const id of missing) {
          previewCache.set(`${lang}:${id}`, { at, text: previews[id] ?? null, ...readings[id] })
        }
      })
      // A failed request is not an answer, so nothing is remembered and the next visit asks again.
      .catch(() => {})
      .finally(() => current && bump((n) => n + 1))
    return () => {
      current = false
    }
  }, [wanted, lang])
  const out: Record<string, { text: string; lang: string }> = {}
  for (const id of ids) {
    const hit = known(lang, id)
    if (!hit?.text) continue
    const tag = LANGUAGES[lang].bcp47
    const form = lang === 'ja' && script !== 'kanji' ? hit[script] : hit.text
    if (form) out[id] = { text: form, lang: scriptLang(lang === 'ja' ? script : 'kanji', tag) }
  }
  return out
}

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

/**
 * The one screen for saying a sentence, for a visitor and a signed-in learner alike: the record
 * button, the typed field and, under them, sample phrases that open a cached example.
 */
export function Speak({
  targetLang,
  anonymous,
  onToday,
  onSignUp,
}: {
  targetLang: LangCode
  anonymous: boolean
  onToday: () => void
  onSignUp: () => void
}) {
  const lang = LANGUAGES[targetLang]
  const { difficulty, setDifficulty, script, direction, setDirection } = usePrefs()
  // A result takes the composer's place, and the direction switch goes with it.
  const [resultOpen, setResultOpen] = useState(false)
  // The three phrases on offer; Shuffle replaces them client side, from the same level.
  const [shown, setShown] = useState(() => pickPhrases(difficulty))
  // The open example is held by id. Its phrase is derived from the language, so switching
  // language loads the same example in the new one instead of dropping it.
  const [view, setView] = useState<View>({ name: 'list' })
  const activeId = view.name === 'example' ? view.id : null
  const [results, setResults] = useState<Record<string, PhraseResult>>({})
  const [failure, setFailure] = useState<{ key: string; message: string; code: string } | null>(
    null,
  )
  const inflight = useRef(new Set<string>())
  const key = activeId === null ? null : `${targetLang}:${activeId}`
  // The server serves examples from its own cache and does not spend the visitor cap.
  const active = key ? (results[key] ?? cache.get(key) ?? null) : null
  const failed = failure && failure.key === key ? failure : null
  const loading = key !== null && !active && !failed
  const previews = usePreviews(
    shown.map((p) => p.id),
    targetLang,
    script,
  )

  useEffect(() => {
    if (key === null || activeId === null || active || failed) return
    if (inflight.current.has(key)) return
    inflight.current.add(key)
    getExample(activeId, targetLang)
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
  }, [key, activeId, targetLang, active, failed])

  const goTo = (next: View) => {
    setFailure(null)
    setView(next)
    window.scrollTo?.(0, 0)
  }
  const chooseLevel = (level: (typeof DIFFICULTIES)[number]) => {
    setDifficulty(level)
    setShown(pickPhrases(level))
  }

  if (view.name === 'example') {
    const back = () => goTo({ name: 'list' })
    return (
      <div>
        {!active && (
          <div className="mode-row">
            <BackChevron onBack={back} />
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
          <PhraseSession
            key={active.audio_mp3}
            english={active.english}
            targetLang={active.target_lang}
            translation={resultTranslation(active)}
            timings={active.timings}
            getAudio={() => Promise.resolve(active.audio_mp3)}
            focusOnMount
            anonymous={anonymous}
            {...sampleTracking(anonymous, view.id)}
            onBack={back}
          />
        )}
      </div>
    )
  }

  const samples = ({ capped }: { capped: boolean }) => (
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
            <button
              className="example-btn"
              onClick={() => goTo({ name: 'example', id: phrase.id })}
            >
              <span className="example-text">
                <span className="example-en" lang="en">
                  {phrase.english}
                </span>
                <span
                  className="example-target muted small"
                  lang={previews[phrase.id]?.lang ?? lang.bcp47}
                >
                  {previews[phrase.id]?.text ?? ''}
                </span>
              </span>
              <span className="example-go muted" aria-hidden="true">
                <ChevronRight />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <button
          className="btn small"
          onClick={() =>
            setShown(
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
      {anonymous && !capped && <SignUpPrompt onSignUp={onSignUp} />}
    </section>
  )

  const progress = (
    <Suspense fallback={null}>
      <ProgressLine key={targetLang} lang={targetLang} onToday={onToday} />
    </Suspense>
  )

  const composer =
    direction === 'target' ? (
      <Suspense fallback={<Skeleton lines={6} reserve="26rem" />}>
        <TargetSpeak
          key={targetLang}
          targetLang={targetLang}
          anonymous={anonymous}
          progress={progress}
          onSignUp={onSignUp}
          onOpen={setResultOpen}
        />
      </Suspense>
    ) : (
      <PracticePanel
        onOpen={setResultOpen}
        targetLang={targetLang}
        anonymous={anonymous}
        onSignUp={onSignUp}
        intro={
          <>
            <h2 className="hero">Your own sentences, in {lang.label}.</h2>
            <p className="speak-line">Say it in English. Hear it, then learn to say it.</p>
          </>
        }
        idleStatus={
          anonymous ? `No account. Up to ${MAX_RECORD_SECONDS} seconds, or type below.` : progress
        }
        statusClass={anonymous ? 'start' : 'start tall'}
        below={samples}
      />
    )

  return (
    <div>
      {!resultOpen && (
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
