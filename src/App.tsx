import { useCallback, useEffect, useState } from 'react'
import { LANGUAGES, LANG_CODES, isLangCode, type LangCode } from '../shared/languages.ts'
import { PracticePanel } from './components/PracticePanel.tsx'
import { backend, initBackend } from './lib/backend.ts'
import { Auth } from './screens/Auth.tsx'
import { History } from './screens/History.tsx'
import { TryIt } from './screens/TryIt.tsx'

type Tab = 'practice' | 'history' | 'try' | 'account'
type Session = { status: 'loading' } | { status: 'out' } | { status: 'in'; email: string }

const LANG_KEY = 'self-translate.lang'

function loadLang(): LangCode {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    return isLangCode(saved) ? saved : 'ja'
  } catch {
    return 'ja'
  }
}

export function App() {
  const [ready, setReady] = useState<'loading' | 'ready' | string>('loading')
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [tab, setTab] = useState<Tab>('try')
  const [lang, setLang] = useState<LangCode>(loadLang)

  const refreshSession = useCallback(async () => {
    const { data } = await backend().auth.getSession()
    const email = data?.session?.user?.email
    if (data?.session) {
      setSession({ status: 'in', email: email ?? '' })
      setTab((t) => (t === 'try' ? 'practice' : t))
    } else {
      setSession({ status: 'out' })
    }
  }, [])

  useEffect(() => {
    initBackend()
      .then(async () => {
        await refreshSession()
        setReady('ready')
      })
      .catch((err: unknown) => setReady((err as Error).message || 'The app could not start.'))
  }, [refreshSession])

  const changeLang = (next: LangCode) => {
    setLang(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // storage can be unavailable in private mode
    }
  }

  if (ready === 'loading') return <p className="center muted boot">Loading</p>
  if (ready !== 'ready') {
    return (
      <main className="shell">
        <p role="alert" className="error">
          {ready}
        </p>
        <p className="muted">You can still reload the page and try again.</p>
      </main>
    )
  }

  const signedIn = session.status === 'in'
  const tabs: Array<[Tab, string]> = signedIn
    ? [
        ['practice', 'Practice'],
        ['history', 'History'],
        ['try', 'Try it'],
        ['account', 'Account'],
      ]
    : [
        ['try', 'Try it'],
        ['account', 'Sign in'],
      ]

  return (
    <div className="shell">
      <header className="top">
        <h1>Self-translate</h1>
        <label className="field inline">
          <span>Learn</span>
          <select value={lang} onChange={(e) => changeLang(e.target.value as LangCode)}>
            {LANG_CODES.map((code) => (
              <option key={code} value={code}>
                {LANGUAGES[code].label}
              </option>
            ))}
          </select>
        </label>
      </header>

      <main>
        {tab === 'practice' && signedIn && (
          <section className="card">
            <PracticePanel targetLang={lang} anonymous={false} />
          </section>
        )}
        {tab === 'history' && signedIn && <History />}
        {tab === 'try' && <TryIt targetLang={lang} />}
        {tab === 'account' &&
          (signedIn ? (
            <section className="card">
              <h2>Account</h2>
              <p>
                Signed in as <strong>{session.email}</strong>
              </p>
              <button
                className="btn"
                onClick={() => {
                  void backend()
                    .auth.signOut()
                    .then(refreshSession)
                    .then(() => setTab('try'))
                }}
              >
                Sign out
              </button>
            </section>
          ) : (
            <Auth
              onSignedIn={() => {
                void refreshSession().then(() => setTab('practice'))
              }}
            />
          ))}
      </main>

      <nav className="tabbar" aria-label="Main">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'nav active' : 'nav'}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}
