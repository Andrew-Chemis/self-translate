import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { DIFFICULTIES, DIFFICULTY_LABELS, pickPhrases } from '../../shared/phrases.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { ApiRequestError, getExample } from '../lib/api.ts'
import { PracticePanel } from '../components/PracticePanel.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { Segmented } from '../components/Segmented.tsx'
import { usePrefs } from '../lib/prefs.tsx'
import { Notice } from '../components/Notice.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import { SignUpPrompt } from '../components/SignUpPrompt.tsx'
import { resultTranslation } from '../lib/phrases.ts'

/** Which screen is open; the open example's id exists only in the view that shows it. */
type View = { name: 'list' } | { name: 'example'; id: string } | { name: 'own' }

const cache = new Map<string, PhraseResult>()

export function TryIt({ targetLang, onSignUp }: { targetLang: LangCode; onSignUp: () => void }) {
  const lang = LANGUAGES[targetLang]
  const { difficulty, setDifficulty } = usePrefs()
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
        setFailure({
          key,
          message:
            err instanceof ApiRequestError
              ? err.message
              : 'Something went wrong. Please try again.',
          code: err instanceof ApiRequestError ? err.code : '',
        }),
      )
      .finally(() => inflight.current.delete(key))
  }, [key, activeId, targetLang, active, failed])

  const goTo = (next: View) => {
    setFailure(null)
    setView(next)
    window.scrollTo?.(0, 0)
  }
  const show = (id: string) => goTo({ name: 'example', id })
  const chooseLevel = (level: (typeof DIFFICULTIES)[number]) => {
    setDifficulty(level)
    setShown(pickPhrases(level))
  }
  const error = failed?.message ?? ''
  const errorCode = failed?.code ?? ''

  if (view.name === 'example') {
    return (
      <div>
        <BackToExamples onBack={() => goTo({ name: 'list' })} />
        {failed && (
          <Notice kind="error" onRetry={() => setFailure(null)}>
            {error}
          </Notice>
        )}
        {errorCode === 'cap_example' && <SignUpPrompt onSignUp={onSignUp} />}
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
            anonymous
          />
        )}
      </div>
    )
  }

  if (view.name === 'own') {
    return (
      <div>
        <BackToExamples onBack={() => goTo({ name: 'list' })} />
        <PracticePanel
          targetLang={targetLang}
          anonymous
          onSignUp={onSignUp}
          title="Say your own sentence"
          backLabel="New sentence"
        />
      </div>
    )
  }

  return (
    <div>
      <section className="card">
        <h2>Try it</h2>
        <p className="muted">
          No account needed. Pick an example to hear it in {lang.label}, or say your own. Example
          audio is made once and shared with every visitor. Your own sentences are not saved without
          an account.
        </p>
        <SignUpPrompt onSignUp={onSignUp} />
        <Segmented
          label="Difficulty"
          value={difficulty}
          onSelect={chooseLevel}
          options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
        />
        <ul className="examples">
          {shown.map((phrase) => (
            <li key={phrase.id}>
              <button className="example-btn" onClick={() => show(phrase.id)}>
                <span lang="en">{phrase.english}</span>
                <span className="example-go muted small" aria-hidden="true">
                  Show it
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
          <button className="btn primary" onClick={() => goTo({ name: 'own' })}>
            Say your own sentence
          </button>
        </div>
      </section>
    </div>
  )
}

function BackToExamples({ onBack }: { onBack: () => void }) {
  return (
    <p className="backrow">
      <button className="btn small" onClick={onBack}>
        {'< Examples'}
      </button>
    </p>
  )
}
