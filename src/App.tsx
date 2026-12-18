import { useCallback, useEffect, useState } from 'react'
import { LANGUAGES, LANG_CODES, isLangCode, type LangCode } from '../shared/languages.ts'
import { ProgressStrip } from './components/ProgressStrip.tsx'
import { Segmented } from './components/Segmented.tsx'
import { Skeleton } from './components/Skeleton.tsx'
import { PrefsProvider } from './lib/prefs.tsx'
import { Notice } from './components/Notice.tsx'
import { PracticePanel } from './components/PracticePanel.tsx'
import { backend, initBackend } from './lib/backend.ts'
import { isResetPath } from './lib/account.ts'
import { Costs } from './screens/Costs.tsx'
import { Account } from './screens/Account.tsx'
import { Auth, type AuthMode } from './screens/Auth.tsx'
import { Privacy } from './screens/Privacy.tsx'
import { ResetPassword } from './screens/ResetPassword.tsx'
import { History } from './screens/History.tsx'
import { TryIt } from './screens/TryIt.tsx'

type Tab = 'practice' | 'history' | 'try' | 'account' | 'privacy' | 'costs'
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
  const [authMode, setAuthMode] = useState<AuthMode>('sign-in')
  const [resetting, setResetting] = useState(() => isResetPath(window.location.pathname))
  const [infoFrom, setInfoFrom] = useState<Tab>('try')
  const [reviewRequest, setReviewRequest] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine !== false)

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

  const boot = useCallback(() => {
    initBackend()
      .then(async () => {
        await refreshSession()
        setReady('ready')
      })
      // The provider's or the browser's own text ("Failed to fetch") is not shown.
      .catch(() => setReady('error'))
  }, [refreshSession])

  useEffect(() => {
    boot()
  }, [boot])
  const retryBoot = () => {
    setReady('loading')
    boot()
  }

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const changeLang = (next: LangCode) => {
    setLang(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // storage can be unavailable in private mode
    }
  }

  if (ready === 'loading') {
    return (
      <main className="shell boot">
        <Skeleton />
      </main>
    )
  }
  if (ready !== 'ready') {
    return (
      <main className="shell">
        <Notice kind="error" onRetry={retryBoot} retryLabel="Retry">
          Could not reach Self-translate. Check your connection and reload.
        </Notice>
      </main>
    )
  }

  const signedIn = session.status === 'in'

  const openInfo = (next: 'privacy' | 'costs') => {
    setInfoFrom(tab === 'privacy' || tab === 'costs' ? infoFrom : tab)
    setTab(next)
  }
  const openPrivacy = () => openInfo('privacy')
  const goSignUp = () => {
    setAuthMode('sign-up')
    setTab('account')
  }
  const finishReset = () => {
    window.history.replaceState(null, '', '/')
    setResetting(false)
    setAuthMode('sign-in')
    setTab('account')
    void refreshSession()
  }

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
    <PrefsProvider>
      <div className="shell">
        <a
          className="skip-link"
          href="#main"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('main')?.focus()
          }}
        >
          Skip to content
        </a>
        <header className="top">
          <h1>Self-translate</h1>
          <Segmented
            label="Language to learn"
            className="lang-toggle"
            value={lang}
            onSelect={changeLang}
            options={LANG_CODES.map((code) => ({
              value: code,
              label: LANGUAGES[code].nativeLabel,
              lang: code,
              name: LANGUAGES[code].label,
            }))}
          />
        </header>

        {!online && (
          <p role="status" className="offline-banner">
            You are offline. Translating and audio need a connection.
          </p>
        )}

        <main id="main" tabIndex={-1}>
          {resetting && <ResetPassword onDone={finishReset} />}
          {!resetting && tab === 'practice' && signedIn && (
            <>
              <section className="card">
                <ProgressStrip
                  key={lang}
                  lang={lang}
                  onReview={() => {
                    setReviewRequest((n) => n + 1)
                    setTab('history')
                  }}
                />
              </section>
              <PracticePanel
                targetLang={lang}
                anonymous={false}
                title="Say a new sentence"
                backLabel="New sentence"
              />
            </>
          )}
          {!resetting && tab === 'history' && signedIn && (
            <History defaultLang={lang} startReview={reviewRequest} />
          )}
          {!resetting && tab === 'try' && <TryIt targetLang={lang} onSignUp={goSignUp} />}
          {!resetting && tab === 'privacy' && <Privacy onBack={() => setTab(infoFrom)} />}
          {!resetting && tab === 'costs' && <Costs onBack={() => setTab(infoFrom)} />}
          {!resetting &&
            tab === 'account' &&
            (signedIn ? (
              <Account
                email={session.email}
                onOpenPrivacy={openPrivacy}
                onSignOut={() => {
                  void backend()
                    .auth.signOut()
                    .then(refreshSession)
                    .then(() => setTab('try'))
                }}
              />
            ) : (
              <Auth
                key={authMode}
                initialMode={authMode}
                onSignedIn={() => {
                  void refreshSession().then(() => setTab('practice'))
                }}
              />
            ))}
        </main>

        <footer className="foot">
          <button className="link" onClick={openPrivacy}>
            Privacy and help
          </button>{' '}
          <button className="link" onClick={() => openInfo('costs')}>
            Costs
          </button>{' '}
          <a className="link foot-link" href="/about.html">
            About
          </a>
        </footer>

        <nav className="tabbar" aria-label="Main">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? 'nav active' : 'nav'}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => {
                if (id === 'account' && !signedIn) setAuthMode('sign-in')
                setTab(id)
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>
    </PrefsProvider>
  )
}
