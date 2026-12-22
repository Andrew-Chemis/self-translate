import { useEffect, useState } from 'react'
import type { UsageSummary } from '../../shared/types.ts'
import {
  MIN_PASSWORD_LENGTH,
  authErrorMessage,
  changePassword,
  requestAccountDeletion,
  type AuthError,
} from '../lib/account.ts'
import { getUsage } from '../lib/api.ts'
import { Notice } from '../components/Notice.tsx'

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setDone(false)
    try {
      await changePassword(current, next)
      setDone(true)
      setCurrent('')
      setNext('')
    } catch (err) {
      setError(authErrorMessage(err as AuthError, 'Could not change the password.'))
    }
    setBusy(false)
  }

  return (
    <section className="card">
      <h2>Change password</h2>
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>Current password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className="field">
          <span>New password</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Please wait' : 'Change password'}
        </button>
      </form>
      {done && <Notice>Password changed.</Notice>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}

function DeleteAccount() {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const send = async () => {
    setBusy(true)
    setError('')
    try {
      await requestAccountDeletion()
      setSent(true)
      setConfirming(false)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  let action: React.ReactNode
  if (sent) {
    action = (
      <Notice>
        Check your email for the confirmation link. Your account stays as it is until you open it.
      </Notice>
    )
  } else if (confirming) {
    action = (
      <div className="row">
        <button className="btn danger" disabled={busy} onClick={() => void send()}>
          {busy ? 'Please wait' : 'Yes, email me the link'}
        </button>
        <button className="btn" disabled={busy} onClick={() => setConfirming(false)}>
          Keep my account
        </button>
      </div>
    )
  } else {
    action = (
      <button className="btn danger" onClick={() => setConfirming(true)}>
        Delete account
      </button>
    )
  }

  return (
    <section className="card">
      <h2>Delete account</h2>
      <p className="muted">
        This deletes your account and every saved sentence, with its audio. It cannot be undone. We
        email a confirmation link to your address; nothing is deleted until you open it.
      </p>
      {action}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}

export function Account({
  email,
  onSignOut,
  onOpenPrivacy,
}: {
  email: string
  onSignOut: () => void
  onOpenPrivacy: () => void
}) {
  const [usage, setUsage] = useState<UsageSummary | null>(null)

  useEffect(() => {
    getUsage()
      .then(setUsage)
      .catch(() => setUsage(null))
  }, [])

  return (
    <>
      <section className="card">
        <h2>Account</h2>
        <p>
          Signed in as <strong>{email}</strong>
        </p>
        {usage && (
          <p>
            <strong>{usage.remaining}</strong> of {usage.limit} sentences left today. The count
            resets at midnight UTC.
          </p>
        )}
        <div className="row">
          <button className="btn" onClick={onSignOut}>
            Sign out
          </button>
          <button className="link" onClick={onOpenPrivacy}>
            Privacy and help
          </button>
        </div>
      </section>
      <ChangePassword />
      <DeleteAccount />
    </>
  )
}
