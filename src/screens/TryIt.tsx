import { useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { ApiRequestError, getExample } from '../lib/api.ts'
import { PracticePanel } from '../components/PracticePanel.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { SignUpPrompt } from '../components/SignUpPrompt.tsx'
import { resultTranslation } from '../lib/phrases.ts'

const cache = new Map<string, PhraseResult>()

export function TryIt({ targetLang, onSignUp }: { targetLang: LangCode; onSignUp: () => void }) {
  const lang = LANGUAGES[targetLang]
  const [active, setActive] = useState<PhraseResult | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')

  // The server serves examples from its own cache and does not spend the visitor cap.
  const load = async (index: number, english: string) => {
    setError('')
    setErrorCode('')
    const key = `${targetLang}:${index}`
    const hit = cache.get(key)
    if (hit) {
      setActive(hit)
      return
    }
    setLoading(english)
    try {
      const result = await getExample(index, targetLang)
      if (result.audio_failed) {
        setError('The audio could not be made for this example. Tap Show it to try again.')
      } else {
        cache.set(key, result)
        setActive(result)
      }
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : 'Something went wrong. Please try again.',
      )
      setErrorCode(err instanceof ApiRequestError ? err.code : '')
    }
    setLoading(null)
  }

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
              <button
                className="btn small"
                disabled={loading !== null}
                onClick={() => void load(index, english)}
              >
                {loading === english ? 'Working' : 'Show it'}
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

      {active && active.target_lang === targetLang && (
        <>
          <PhraseSession
            key={active.audio_mp3}
            english={active.english}
            targetLang={active.target_lang}
            translation={resultTranslation(active)}
            timings={active.timings}
            getAudio={() => Promise.resolve(active.audio_mp3)}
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
