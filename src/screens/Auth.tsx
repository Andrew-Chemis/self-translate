import { useState } from 'react'
import { authErrorMessage, requestPasswordReset, type AuthError } from '../lib/account.ts'
import { backend } from '../lib/backend.ts'

export type AuthMode = 'sign-in' | 'sign-up' | 'forgot'

export function Auth({
  onSignedIn,
  initialMode = 'sign-in',
}: {
  onSignedIn: () => void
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
      <h2>
        {mode === 'sign-in'
          ? 'Sign in'
          : mode === 'sign-up'
            ? 'Create an account'
            : 'Reset your password'}
      </h2>
      <p className="muted">
        {mode === 'forgot'
          ? 'Enter your email and we will send you a link to choose a new password.'
          : mode === 'sign-up'
            ? 'Create a free account to save your sentences and practice them again.'
            : 'Sign in to see your saved sentences and practice them again.'}
      </p>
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
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <button className="btn primary wide" type="submit" disabled={busy}>
          {busy
            ? 'Please wait'
            : mode === 'sign-in'
              ? 'Sign in'
              : mode === 'sign-up'
                ? 'Create account'
                : 'Send reset link'}
        </button>
      </form>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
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
        <button
          className="link"
          onClick={() =>
            go(mode === 'sign-up' ? 'sign-in' : mode === 'sign-in' ? 'sign-up' : 'sign-in')
          }
        >
          {mode === 'sign-in'
            ? 'New here? Create an account'
            : mode === 'sign-up'
              ? 'Already have an account? Sign in'
              : 'Back to sign in'}
        </button>
      </p>
    </section>
  )
}
