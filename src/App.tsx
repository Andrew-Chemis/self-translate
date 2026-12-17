import { useCallback, useEffect, useState } from 'react'
import { LANGUAGES, LANG_CODES, isLangCode, type LangCode } from '../shared/languages.ts'
import { ProgressStrip } from './components/ProgressStrip.tsx'
import { Segmented } from './components/Segmented.tsx'
import { Skeleton } from './components/Skeleton.tsx'
import { PrefsProvider } from './lib/prefs.tsx'
import { SayItPractice } from './components/SayItPractice.tsx'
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
  const [practiceMode, setPracticeMode] = useState<'translate' | 'say'>('translate')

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
        <p role="alert" className="error">
          {ready}
        </p>
        <p className="muted">You can still reload the page and try again.</p>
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

        <main>
          {resetting && <ResetPassword onDone={finishReset} />}
          {!resetting && tab === 'practice' && signedIn && (
            <section className="card">
              <ProgressStrip
                lang={lang}
                onReview={() => {
                  setReviewRequest((n) => n + 1)
                  setTab('history')
                }}
              />
              <Segmented
                label="Practice mode"
                value={practiceMode}
                onSelect={setPracticeMode}
                options={[
                  { value: 'translate', label: 'Translate' },
                  { value: 'say', label: 'Say it' },
                ]}
              />
              {practiceMode === 'translate' ? (
                <PracticePanel targetLang={lang} anonymous={false} />
              ) : (
                <SayItPractice targetLang={lang} />
              )}
            </section>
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
          </button>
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
