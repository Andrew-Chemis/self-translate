import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { LANGUAGES, LANG_CODES, isLangCode, type LangCode } from '../shared/languages.ts'
import { Segmented } from './components/Segmented.tsx'
import { Skeleton } from './components/Skeleton.tsx'
import { PrefsProvider } from './lib/prefs.tsx'
import { TodayLinkProvider } from './lib/nav.tsx'
import { Notice } from './components/Notice.tsx'
import { PracticePanel } from './components/PracticePanel.tsx'
import { backend, initBackend } from './lib/backend.ts'
import { isResetPath } from './lib/account.ts'
import { LEARN_KEY } from './lib/learnKey.ts'
import { loadEnum, saveItem } from './lib/storage.ts'
import type { DueCount } from './lib/dueCount.ts'
import type { AuthMode } from './screens/Auth.tsx'
import { TryIt } from './screens/TryIt.tsx'

// Signed-in and secondary screens load on first visit; Try it is the first paint.
const Account = lazy(() => import('./screens/Account.tsx').then((m) => ({ default: m.Account })))
const Auth = lazy(() => import('./screens/Auth.tsx').then((m) => ({ default: m.Auth })))
const Costs = lazy(() => import('./screens/Costs.tsx').then((m) => ({ default: m.Costs })))
const History = lazy(() => import('./screens/History.tsx').then((m) => ({ default: m.History })))
const Today = lazy(() => import('./screens/Today.tsx').then((m) => ({ default: m.Today })))
const ProgressStrip = lazy(() =>
  import('./components/ProgressStrip.tsx').then((m) => ({ default: m.ProgressStrip })),
)
const Privacy = lazy(() => import('./screens/Privacy.tsx').then((m) => ({ default: m.Privacy })))
const ResetPassword = lazy(() =>
  import('./screens/ResetPassword.tsx').then((m) => ({ default: m.ResetPassword })),
)

const NONE_DUE: DueCount = { parts: 0, phrases: 0, total: 0 }

/** Whether a visitor has progress on this device; without any, the learning code is not loaded. */
function hasLocalLearning(): boolean {
  try {
    return localStorage.getItem(LEARN_KEY) !== null
  } catch {
    return false
  }
}

/** The due count, from the learning code that loads on demand; none when it cannot be read. */
async function dueNow(lang: LangCode, anonymous: boolean): Promise<DueCount> {
  if (anonymous && !hasLocalLearning()) return NONE_DUE
  try {
    const { loadDue } = await import('./lib/dueCount.ts')
    return await loadDue(lang, anonymous, new Date())
  } catch {
    return NONE_DUE
  }
}

/**
 * Reads the due count after boot, never before the first screen, and again when the page comes
 * back into view. A signed-in learner is taken to Today when something is due.
 */
function useDueCount({
  enabled,
  signedIn,
  lang,
  setDue,
  onFirstDue,
}: {
  enabled: boolean
  signedIn: boolean
  lang: LangCode
  setDue: (count: DueCount) => void
  onFirstDue: () => void
}): () => void {
  const latest = useRef(0)
  const land = useRef(onFirstDue)
  useEffect(() => {
    land.current = onFirstDue
  })
  const refresh = useCallback(() => {
    if (!enabled) return
    const mine = ++latest.current
    void dueNow(lang, !signedIn).then((count) => {
      if (mine !== latest.current) return
      setDue(count)
      if (signedIn && count.total > 0) land.current()
    })
  }, [enabled, signedIn, lang, setDue])
  useEffect(refresh, [refresh])
  useEffect(() => {
    const again = () => document.visibilityState !== 'hidden' && refresh()
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [refresh])
  return refresh
}

/** A dot between footer links, so adjacent words do not read as one phrase. */
const Sep = () => (
  <span className="foot-sep" aria-hidden="true">
    ·
  </span>
)

function tabsFor(signedIn: boolean): Array<[Tab, string]> {
  return signedIn
    ? [
        ['today', 'Today'],
        ['try', 'Try it'],
        ['practice', 'Practice'],
        ['history', 'History'],
        ['account', 'Account'],
      ]
    : [
        ['today', 'Today'],
        ['try', 'Try it'],
        ['account', 'Sign in'],
      ]
}

const landingTab = (due: number): Tab => (due > 0 ? 'today' : 'practice')

type Tab = 'practice' | 'today' | 'history' | 'try' | 'account' | 'privacy' | 'costs'
type Session = { status: 'loading' } | { status: 'out' } | { status: 'in'; email: string }

const LANG_KEY = 'self-translate.lang'

export function App() {
  const [ready, setReady] = useState<'loading' | 'ready' | string>('loading')
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [tab, setTab] = useState<Tab>('try')
  // Set by any move the learner makes, so a count that arrives late never takes them off their screen.
  const navigated = useRef(false)
  const navigate = useCallback((next: Tab) => {
    navigated.current = true
    setTab(next)
  }, [])
  // Bumped by the title link so the home screen remounts at its start, even when already open.
  const [homeKey, setHomeKey] = useState(0)
  const [lang, setLang] = useState<LangCode>(() => loadEnum(LANG_KEY, isLangCode, 'ja'))
  const [authMode, setAuthMode] = useState<AuthMode>('sign-in')
  const [resetting, setResetting] = useState(() => isResetPath(window.location.pathname))
  const [infoFrom, setInfoFrom] = useState<Tab>('try')
  const [due, setDue] = useState<DueCount | null>(null)
  const dueTotal = due?.total ?? 0
  const [online, setOnline] = useState(() => navigator.onLine !== false)

  const refreshSession = useCallback(async () => {
    const { data } = await backend().auth.getSession()
    const email = data?.session?.user?.email
    if (data?.session) {
      setSession({ status: 'in', email: email ?? '' })
      if (!navigated.current) setTab('practice')
    } else {
      setSession({ status: 'out' })
      setDue(null)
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

  const sessionStatus = session.status
  const refreshDue = useDueCount({
    enabled: ready === 'ready' && sessionStatus !== 'loading',
    signedIn: sessionStatus === 'in',
    lang,
    setDue,
    onFirstDue: () => {
      if (!navigated.current) setTab('today')
    },
  })

  const changeLang = (next: LangCode) => {
    setLang(next)
    saveItem(LANG_KEY, next)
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
  const goHome = () => {
    setResetting(false)
    navigate(signedIn ? landingTab(dueTotal) : 'try')
    setHomeKey((k) => k + 1)
    window.scrollTo?.(0, 0)
  }

  const openInfo = (next: 'privacy' | 'costs') => {
    setInfoFrom(tab === 'privacy' || tab === 'costs' ? infoFrom : tab)
    navigate(next)
  }
  const openPrivacy = () => openInfo('privacy')
  const goSignUp = () => {
    setAuthMode('sign-up')
    navigate('account')
  }
  const finishReset = () => {
    window.history.replaceState(null, '', '/')
    setResetting(false)
    setAuthMode('sign-in')
    navigate('account')
    void refreshSession()
  }

  const tabs = tabsFor(signedIn)
  const shown = resetting ? null : tab

  return (
    <PrefsProvider>
      <TodayLinkProvider value={() => navigate('today')}>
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
            <h1>
              <a
                className="home-link"
                href="/"
                onClick={(e) => {
                  e.preventDefault()
                  goHome()
                }}
              >
                Self-translate
              </a>
            </h1>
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
            <output className="offline-banner">
              You are offline. Translating and audio need a connection.
            </output>
          )}

          <main id="main" tabIndex={-1}>
            <Suspense fallback={<Skeleton />}>
              {resetting && <ResetPassword onDone={finishReset} />}
              {shown === 'practice' && signedIn && (
                <>
                  <section className="card">
                    <ProgressStrip key={lang} lang={lang} onToday={() => navigate('today')} />
                  </section>
                  <PracticePanel
                    key={homeKey}
                    targetLang={lang}
                    anonymous={false}
                    title="Say a new sentence"
                    backLabel="New sentence"
                  />
                </>
              )}
              {shown === 'today' && (
                <Today
                  key={`${lang}:${homeKey}`}
                  lang={lang}
                  anonymous={!signedIn}
                  onSignUp={goSignUp}
                  onTryIt={() => navigate(signedIn ? 'practice' : 'try')}
                  due={due}
                  onSessionEnd={refreshDue}
                />
              )}
              {shown === 'history' && signedIn && (
                <History
                  defaultLang={lang}
                  onToday={() => navigate('today')}
                  onNewSentence={() => navigate('practice')}
                />
              )}
              {shown === 'try' && (
                <TryIt
                  key={homeKey}
                  targetLang={lang}
                  dueTotal={dueTotal}
                  onToday={() => navigate('today')}
                  onSignUp={goSignUp}
                />
              )}
              {shown === 'privacy' && <Privacy onBack={() => navigate(infoFrom)} />}
              {shown === 'costs' && <Costs onBack={() => navigate(infoFrom)} />}
              {shown === 'account' &&
                (signedIn ? (
                  <Account
                    email={session.email}
                    onOpenPrivacy={openPrivacy}
                    onSignOut={() => {
                      void backend()
                        .auth.signOut()
                        .then(refreshSession)
                        .then(() => navigate('try'))
                    }}
                  />
                ) : (
                  <Auth
                    key={authMode}
                    initialMode={authMode}
                    onSignedIn={() => {
                      navigated.current = false
                      void refreshSession()
                    }}
                  />
                ))}
            </Suspense>
          </main>

          <footer className="foot">
            <button className="link" onClick={openPrivacy}>
              Privacy and help
            </button>{' '}
            <Sep />{' '}
            <button className="link" onClick={() => openInfo('costs')}>
              Costs
            </button>{' '}
            <Sep />{' '}
            <a className="link foot-link" href="/about.html">
              About
            </a>{' '}
            <Sep />{' '}
            <a className="link foot-link" href="https://andrewchemis.dev">
              By Andrew Chemis
            </a>
          </footer>

          <nav className="tabbar" aria-label="Main">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                className={tab === id ? 'nav active' : 'nav'}
                aria-current={tab === id ? 'page' : undefined}
                aria-describedby={id === 'today' ? 'today-due' : undefined}
                onClick={() => {
                  if (id === 'account' && !signedIn) setAuthMode('sign-in')
                  navigate(id)
                }}
              >
                {label}
                {id === 'today' && (
                  <>
                    <span
                      className="nav-dot"
                      aria-hidden="true"
                      style={{ opacity: dueTotal > 0 && tab !== 'today' ? 1 : 0 }}
                    />
                  </>
                )}
              </button>
            ))}
            <span id="today-due" className="sr-only">
              {dueTotal > 0 ? `${dueTotal} due` : ''}
            </span>
          </nav>
        </div>
      </TodayLinkProvider>
    </PrefsProvider>
  )
}
