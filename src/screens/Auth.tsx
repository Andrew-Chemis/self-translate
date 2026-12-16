import { useState } from 'react'
import { backend } from '../lib/backend.ts'

type Mode = 'sign-in' | 'sign-up'

interface AuthError {
  code?: string
  message?: string
  retryAfter?: number
}

function friendly(error: AuthError, mode: Mode): string {
  switch (error.code) {
    case 'EMAIL_NOT_VERIFIED':
      return 'Verify your email first. We just sent a new link; check your inbox.'
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Wrong email or password.'
    case 'over_request_rate_limit':
      return `Too many attempts. Wait ${error.retryAfter ?? 60} seconds and try again.`
    default:
      return (
        error.message ||
        (mode === 'sign-in' ? 'Could not sign in.' : 'Could not create the account.')
      )
  }
}

export function Auth({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>('sign-in')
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
      if (mode === 'sign-up') {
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
      setError(friendly(err as AuthError, mode))
    }
    setBusy(false)
  }

  return (
    <section className="card">
      <h2>{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</h2>
      <p className="muted">Sign in to save phrases and practice them again later.</p>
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
        <button className="btn primary wide" type="submit" disabled={busy}>
          {busy ? 'Please wait' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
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
        <button
          className="link"
          onClick={() => {
            setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
            setError('')
            setNotice('')
          }}
        >
          {mode === 'sign-in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </p>
    </section>
  )
}
