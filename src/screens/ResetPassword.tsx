import { useState } from 'react'
import {
  MIN_PASSWORD_LENGTH,
  authErrorMessage,
  resetPassword,
  type AuthError,
} from '../lib/account.ts'
import { Notice } from '../components/Notice.tsx'

/**
 * The page the reset link lands on: the backend sends the user here with ?token= added.
 * `spa_fallback` in amplify.jsonc makes the static host serve index.html for this path.
 */
export function ResetPassword({ onDone }: { onDone: () => void }) {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await resetPassword(token, password)
      setFinished(true)
    } catch (err) {
      setError(authErrorMessage(err as AuthError, 'Could not reset the password.'))
    }
    setBusy(false)
  }

  if (!token) {
    return (
      <section className="card">
        <h2>Reset your password</h2>
        <p className="error">
          This reset link is incomplete. Request a new one from the sign-in page.
        </p>
        <button className="btn primary wide" onClick={onDone}>
          Back to sign in
        </button>
      </section>
    )
  }

  if (finished) {
    return (
      <section className="card">
        <h2>Password changed</h2>
        <Notice>
          Your password was changed and you were signed out everywhere. Sign in with the new one.
        </Notice>
        <button className="btn primary wide" onClick={onDone}>
          Go to sign in
        </button>
      </section>
    )
  }

  return (
    <section className="card">
      <h2>Choose a new password</h2>
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>New password</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="btn primary wide" type="submit" disabled={busy}>
          {busy ? 'Please wait' : 'Set new password'}
        </button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
