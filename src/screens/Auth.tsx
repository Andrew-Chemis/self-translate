import { useState } from 'react'
import {
  MIN_PASSWORD_LENGTH,
  authErrorMessage,
  requestPasswordReset,
  type AuthError,
} from '../lib/account.ts'
import { backend } from '../lib/backend.ts'
import { GoogleButton } from '../components/GoogleButton.tsx'
import { Notice } from '../components/Notice.tsx'

export type AuthMode = 'sign-in' | 'sign-up' | 'forgot'

const COPY: Record<
  AuthMode,
  { title: string; intro: string; submit: string; switchLabel: string; switchTo: AuthMode }
> = {
  'sign-in': {
    title: 'Sign in',
    intro: 'Sign in to see your saved sentences and practice them again.',
    submit: 'Sign in',
    switchLabel: 'New here? Create an account',
    switchTo: 'sign-up',
  },
  'sign-up': {
    title: 'Create an account',
    intro: 'Create a free account to save your sentences and practice them again.',
    submit: 'Create account',
    switchLabel: 'Already have an account? Sign in',
    switchTo: 'sign-in',
  },
  forgot: {
    title: 'Reset your password',
    intro: 'Enter your email and we will send you a link to choose a new password.',
    submit: 'Send reset link',
    switchLabel: 'Back to sign in',
    switchTo: 'sign-in',
  },
}

export function Auth({
  onSignedIn,
  onSignedUp,
  initialMode = 'sign-in',
}: {
  onSignedIn: () => void
  /** An account was created; it is used only after the emailed link and a sign-in. */
  onSignedUp?: () => void
  initialMode?: AuthMode
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'forgot') {
        await requestPasswordReset(email)
        setNotice('If that address has an account, we emailed a link to reset the password.')
      } else if (mode === 'sign-up') {
        const { error: err } = await backend().auth.signUp.email({
          email,
          password,
          name: email.split('@')[0] ?? email,
          callbackURL: window.location.origin,
        })
        if (err) throw err
        onSignedUp?.()
        setNotice('Account created. Open the verification link we emailed you, then sign in.')
        setMode('sign-in')
        setPassword('')
      } else {
        const { error: err } = await backend().auth.signIn.email({ email, password })
        if (err) throw err
        onSignedIn()
      }
    } catch (err) {
      setError(
        authErrorMessage(
          err as AuthError,
          mode === 'sign-up' ? 'Could not create the account.' : 'Could not sign in.',
        ),
      )
    }
    setBusy(false)
  }

  const go = (next: AuthMode) => {
    setMode(next)
    setError('')
    setNotice('')
  }

  return (
    <section className="card">
      <h2>{COPY[mode].title}</h2>
      <p className="muted">{COPY[mode].intro}</p>
      {mode !== 'forgot' && (
        <>
          <GoogleButton onLeave={onSignedUp} />
          <p className="or muted">or use your email</p>
        </>
      )}
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {mode !== 'forgot' && (
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <button className="btn primary wide" type="submit" disabled={busy}>
          {busy ? 'Please wait' : COPY[mode].submit}
        </button>
      </form>
      {notice && <Notice>{notice}</Notice>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="center">
        {mode === 'sign-in' && (
          <>
            <button className="link" onClick={() => go('forgot')}>
              Forgot password?
            </button>
            <br />
          </>
        )}
        <button className="link" onClick={() => go(COPY[mode].switchTo)}>
          {COPY[mode].switchLabel}
        </button>
      </p>
    </section>
  )
}
