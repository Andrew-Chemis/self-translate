import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { ApiRequestError, getExample } from '../lib/api.ts'
import { PracticePanel } from '../components/PracticePanel.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import { SignUpPrompt } from '../components/SignUpPrompt.tsx'
import { resultTranslation } from '../lib/phrases.ts'

const cache = new Map<string, PhraseResult>()

export function TryIt({ targetLang, onSignUp }: { targetLang: LangCode; onSignUp: () => void }) {
  const lang = LANGUAGES[targetLang]
  // Which example is open. Its phrase is derived from the language, so switching language
  // loads the same example in the new one instead of dropping it.
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [results, setResults] = useState<Record<string, PhraseResult>>({})
  const [failure, setFailure] = useState<{ key: string; message: string; code: string } | null>(
    null,
  )
  const inflight = useRef(new Set<string>())
  const key = activeIndex === null ? null : `${targetLang}:${activeIndex}`
  // The server serves examples from its own cache and does not spend the visitor cap.
  const active = key ? (results[key] ?? cache.get(key) ?? null) : null
  const failed = failure && failure.key === key ? failure : null
  const loading = key !== null && !active && !failed

  useEffect(() => {
    if (key === null || activeIndex === null || active || failed) return
    if (inflight.current.has(key)) return
    inflight.current.add(key)
    getExample(activeIndex, targetLang)
      .then((result) => {
        if (result.audio_failed) {
          setFailure({
            key,
            message: 'The audio could not be made for this example. Tap Show it to try again.',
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
  }, [key, activeIndex, targetLang, active, failed])

  const show = (index: number) => {
    setFailure(null)
    setActiveIndex(index)
  }
  const error = failed?.message ?? ''
  const errorCode = failed?.code ?? ''

  return (
    <div>
      <section className="card">
        <h2>Try it</h2>
        <p className="muted">
          No account needed. Pick an example to hear it in {lang.label}, or record your own below.
          Audio is generated when you tap, and nothing is saved.
        </p>
        <SignUpPrompt onSignUp={onSignUp} />
        <ul className="examples">
          {lang.examples.map((english, index) => (
            <li key={english}>
              <span lang="en">{english}</span>
              <button className="btn small" disabled={loading} onClick={() => show(index)}>
                {loading && activeIndex === index ? 'Working' : 'Show it'}
              </button>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {errorCode === 'cap_example' && <SignUpPrompt onSignUp={onSignUp} />}
      </section>

      {loading !== null &&
        activeIndex !== null &&
        (!active || active.target_lang !== targetLang) && <Skeleton lines={4} />}
      {active && (
        <>
          <PhraseSession
            key={active.audio_mp3}
            english={active.english}
            targetLang={active.target_lang}
            translation={resultTranslation(active)}
            timings={active.timings}
            getAudio={() => Promise.resolve(active.audio_mp3)}
            focusOnMount
          />
        </>
      )}

      <section className="card">
        <h2>Say your own</h2>
        <PracticePanel targetLang={targetLang} anonymous onSignUp={onSignUp} />
      </section>
    </div>
  )
}
