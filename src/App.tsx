import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { LANGUAGES, LANG_CODES, isLangCode, type LangCode } from '../shared/languages.ts'
import { ScreenBoundary } from './components/ScreenBoundary.tsx'
import { Segmented } from './components/Segmented.tsx'
import type { Draft } from './components/PracticePanel.tsx'
import { Skeleton } from './components/Skeleton.tsx'
import { PrefsProvider } from './lib/prefs.tsx'
import { TodayLinkProvider } from './lib/nav.tsx'
import { Notice } from './components/Notice.tsx'
import { backend, initBackend } from './lib/backend.ts'
import { isResetLink } from './lib/account.ts'
import { loadEnum, saveItem } from './lib/storage.ts'
import { STARTED_KEY, hasLocalLearning, isNewVisitor } from './lib/visitor.ts'
import type { DueCount } from './lib/dueCount.ts'
import { useBrowserBack } from './lib/useBrowserBack.ts'
import type { AuthMode } from './screens/Auth.tsx'
import { Speak } from './screens/Speak.tsx'

// Signed-in and secondary screens load on first visit; Speak is the first paint.
const Account = lazy(() => import('./screens/Account.tsx').then((m) => ({ default: m.Account })))
const Auth = lazy(() => import('./screens/Auth.tsx').then((m) => ({ default: m.Auth })))
const Costs = lazy(() => import('./screens/Costs.tsx').then((m) => ({ default: m.Costs })))
const History = lazy(() => import('./screens/History.tsx').then((m) => ({ default: m.History })))
const Today = lazy(() => import('./screens/Today.tsx').then((m) => ({ default: m.Today })))
const Privacy = lazy(() => import('./screens/Privacy.tsx').then((m) => ({ default: m.Privacy })))
const ResetPassword = lazy(() =>
  import('./screens/ResetPassword.tsx').then((m) => ({ default: m.ResetPassword })),
)

const NONE_DUE: DueCount = { parts: 0, phrases: 0, total: 0 }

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
        ['speak', 'Speak'],
        ['today', 'Today'],
        ['history', 'History'],
        ['account', 'Account'],
      ]
    : [
        ['speak', 'Speak'],
        ['today', 'Today'],
        ['account', 'Sign in'],
      ]
}

const landingTab = (due: number): Tab => (due > 0 ? 'today' : 'speak')

type Tab = 'speak' | 'today' | 'history' | 'account' | 'privacy' | 'costs'
const isInfo = (tab: Tab): boolean => tab === 'privacy' || tab === 'costs'

/** Back goes from a footer page to the tab under it, and from a tab to Speak. */
function useTabBack(tab: Tab, infoFrom: Tab, navigate: (next: Tab) => void) {
  const under = isInfo(tab) ? infoFrom : tab
  useBrowserBack(() => navigate('speak'), under !== 'speak')
  useBrowserBack(() => navigate(infoFrom), isInfo(tab))
}

type Session = { status: 'loading' } | { status: 'out' } | { status: 'in'; email: string }

function Foot({
  landing,
  onPrivacy,
  onCosts,
}: {
  landing: boolean
  onPrivacy: () => void
  onCosts: () => void
}) {
  // With no tab bar on the landing page, these links are its navigation.
  const Links = landing ? 'nav' : 'div'
  return (
    <footer className="foot">
      <Links aria-label={landing ? 'More' : undefined}>
        <button className="link" onClick={onPrivacy}>
          Privacy and help
        </button>{' '}
        <Sep />{' '}
        <button className="link" onClick={onCosts}>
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
      </Links>
    </footer>
  )
}

function TopBar({
  landing,
  lang,
  onLang,
  onHome,
  onSignIn,
}: {
  landing: boolean
  lang: LangCode
  onLang: (lang: LangCode) => void
  onHome: () => void
  onSignIn: () => void
}) {
  // The landing page's own headline is its h1.
  const Brand = landing ? 'div' : 'h1'
  return (
    <header className="top">
      <Brand className="brand">
        <a
          className="home-link"
          href="/"
          onClick={(e) => {
            e.preventDefault()
            onHome()
          }}
        >
          Self-translate
        </a>
      </Brand>
      <Segmented
        label="Language to learn"
        className="lang-toggle"
        value={lang}
        onSelect={onLang}
        options={LANG_CODES.map((code) => ({
          value: code,
          label: LANGUAGES[code].nativeLabel,
          lang: code,
          name: LANGUAGES[code].label,
        }))}
      />
      {landing && (
        <button className="link" onClick={onSignIn}>
          Sign in
        </button>
      )}
    </header>
  )
}

function TabBar({
  tab,
  signedIn,
  due,
  onTab,
}: {
  tab: Tab
  signedIn: boolean
  due: number
  onTab: (tab: Tab) => void
}) {
  return (
    <nav className="tabbar" aria-label="Main">
      {tabsFor(signedIn).map(([id, label]) => (
        <button
          key={id}
          className={tab === id ? 'nav active' : 'nav'}
          aria-current={tab === id ? 'page' : undefined}
          aria-describedby={id === 'today' ? 'today-due' : undefined}
          onClick={() => onTab(id)}
        >
          {label}
          {id === 'today' && (
            <span
              className="nav-dot"
              aria-hidden="true"
              style={{ opacity: due > 0 && tab !== 'today' ? 1 : 0 }}
            />
          )}
        </button>
      ))}
      <span id="today-due" className="sr-only">
        {due > 0 ? `${due} due` : ''}
      </span>
    </nav>
  )
}

function Booting({ state, onRetry }: { state: string; onRetry: () => void }) {
  if (state === 'loading')
    return (
      <main className="shell boot">
        <Skeleton />
      </main>
    )
  return (
    <main className="shell">
      <Notice kind="error" onRetry={onRetry} retryLabel="Retry">
        Could not reach Self-translate. Check your connection and reload.
      </Notice>
    </main>
  )
}

const NO_DRAFT: Draft = { text: '', translated: null }

const LANG_KEY = 'self-translate.lang'

/** A link may name the language, such as `/?lang=es`; else the one used last in this browser. */
function startLang(): LangCode {
  const asked = new URLSearchParams(window.location.search).get('lang')
  return isLangCode(asked) ? asked : loadEnum(LANG_KEY, isLangCode, 'ja')
}

export function App() {
  const [ready, setReady] = useState<'loading' | 'ready' | string>('loading')
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [tab, setTab] = useState<Tab>('speak')
  // Set by any move the learner makes, so a count that arrives late never takes them off their screen.
  const navigated = useRef(false)
  const navigate = useCallback((next: Tab) => {
    navigated.current = true
    setTab(next)
    window.scrollTo?.(0, 0)
  }, [])
  // Bumped by the title link so the home screen remounts at its start, even when already open.
  const [homeKey, setHomeKey] = useState(0)
  const [lang, setLang] = useState<LangCode>(startLang)
  const [firstVisit] = useState(isNewVisitor)
  const [fresh, setFresh] = useState(firstVisit)
  const markStarted = useCallback(() => {
    saveItem(STARTED_KEY, '1')
    setFresh(false)
  }, [])
  // Typing, recording or opening a sample is a move too: a session or count that arrives after it
  // must not replace the screen.
  useEffect(() => {
    const settle = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('#main')) navigated.current = true
    }
    document.addEventListener('input', settle)
    document.addEventListener('click', settle, true)
    return () => {
      document.removeEventListener('input', settle)
      document.removeEventListener('click', settle, true)
    }
  }, [])
  const [authMode, setAuthMode] = useState<AuthMode>('sign-in')
  const [resetting, setResetting] = useState(() => isResetLink(window.location.search))
  const [infoFrom, setInfoFrom] = useState<Tab>('speak')
  useTabBack(tab, infoFrom, navigate)
  const [due, setDue] = useState<DueCount | null>(null)
  const dueTotal = due?.total ?? 0
  const [online, setOnline] = useState(() => navigator.onLine !== false)

  // The sentence on Speak. It belongs to whoever is signed in, so a change of account drops it.
  const draft = useRef<Draft>(NO_DRAFT)
  const account = useRef<string | null>(null)
  const settleAccount = useCallback((email: string) => {
    if (account.current !== null && account.current !== email) draft.current = NO_DRAFT
    account.current = email
  }, [])

  const refreshSession = useCallback(async () => {
    const { data } = await backend().auth.getSession()
    const email = data?.session?.user?.email
    settleAccount(data?.session ? (email ?? 'signed in') : '')
    if (data?.session) {
      setSession({ status: 'in', email: email ?? '' })
      markStarted()
      if (!navigated.current) setTab('speak')
    } else {
      setSession({ status: 'out' })
      setDue(null)
    }
  }, [markStarted, settleAccount])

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

  const landing = fresh && session.status !== 'in' && tab === 'speak' && !resetting
  // Speak needs no account, so a first visit does not wait for the sign-in service. This holds
  // after a phrase opens too, or the boot screen would take that phrase away.
  const early = firstVisit && ['speak', 'privacy', 'costs'].includes(tab) && !resetting

  if (ready !== 'ready' && !early) return <Booting state={ready} onRetry={retryBoot} />

  const signedIn = session.status === 'in'
  const goHome = () => {
    draft.current = NO_DRAFT
    setResetting(false)
    navigate(signedIn ? landingTab(dueTotal) : 'speak')
    setHomeKey((k) => k + 1)
  }

  const openInfo = (next: 'privacy' | 'costs') => {
    setInfoFrom(isInfo(tab) ? infoFrom : tab)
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

  const openSignIn = () => {
    setAuthMode('sign-in')
    navigate('account')
  }
  const openTab = (id: Tab) => (id === 'account' && !signedIn ? openSignIn() : navigate(id))

  const shown = resetting ? null : tab

  return (
    <PrefsProvider>
      <TodayLinkProvider value={() => navigate('today')}>
        <div className={landing ? 'shell landing' : 'shell'}>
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
          <TopBar
            landing={landing}
            lang={lang}
            onLang={changeLang}
            onHome={goHome}
            onSignIn={openSignIn}
          />

          {!online && (
            <output className="offline-banner">
              You are offline. Translating and audio need a connection.
            </output>
          )}

          <main id="main" tabIndex={-1}>
            <ScreenBoundary key={resetting ? 'reset' : tab}>
              <Suspense fallback={<Skeleton />}>
                {resetting && <ResetPassword onDone={finishReset} />}
                {shown === 'today' && (
                  <Today
                    key={`${lang}:${homeKey}`}
                    lang={lang}
                    anonymous={!signedIn}
                    onSignUp={goSignUp}
                    onSpeak={() => navigate('speak')}
                    onSessionEnd={refreshDue}
                  />
                )}
                {shown === 'history' && signedIn && (
                  <History
                    defaultLang={lang}
                    onToday={() => navigate('today')}
                    onNewSentence={() => navigate('speak')}
                  />
                )}
                {shown === 'speak' && (
                  <Speak
                    key={homeKey}
                    draftRef={draft}
                    targetLang={lang}
                    anonymous={!signedIn}
                    onToday={() => navigate('today')}
                    onSignUp={goSignUp}
                    landing={landing}
                    onStarted={markStarted}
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
                          .then(() => navigate('speak'))
                      }}
                    />
                  ) : (
                    <Auth
                      key={authMode}
                      initialMode={authMode}
                      onSignedUp={markStarted}
                      onSignedIn={() => {
                        navigated.current = false
                        void refreshSession()
                      }}
                    />
                  ))}
              </Suspense>
            </ScreenBoundary>
          </main>

          <Foot landing={landing} onPrivacy={openPrivacy} onCosts={() => openInfo('costs')} />

          {!landing && <TabBar tab={tab} signedIn={signedIn} due={dueTotal} onTab={openTab} />}
        </div>
      </TodayLinkProvider>
    </PrefsProvider>
  )
}
