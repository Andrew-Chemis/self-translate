import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { ServerConfig } from '../config.ts'
import { ApiError, logProviderError } from '../errors.ts'

export interface Accounts {
  /**
   * Deletes an account when the proof is its own; false when it is not. Every saved row goes with
   * it, because each owner column cascades from the user.
   */
  delete(userId: string, proof: OwnerProof): Promise<boolean>
}

/** A learner who only uses Google has no password, so a sign-in made just now stands in for it. */
export type OwnerProof = { password: string } | { sessionId: string }

/** How long after signing in a learner can delete the account without a password. */
const FRESH_SIGN_IN_MS = 5 * 60_000

/** Whether `sessionId` is one of `sessions` and started within the last `FRESH_SIGN_IN_MS`. */
export function isFreshSignIn(
  sessions: readonly { id: string; createdAt?: string }[],
  sessionId: string,
  now: number,
): boolean {
  const started = Date.parse(sessions.find((s) => s.id === sessionId)?.createdAt ?? '')
  return now - started < FRESH_SIGN_IN_MS
}

/** The session a token was issued for. Call it only once the backend has accepted the token. */
export function sessionIdOf(jwt: string): string {
  try {
    const claims: unknown = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString())
    const sid = (claims as { sid?: unknown } | null)?.sid
    return typeof sid === 'string' ? sid : ''
  } catch {
    return ''
  }
}

function unavailable(err: unknown): ApiError {
  logProviderError('account-delete', err)
  return new ApiError(
    'internal',
    503,
    'Your account could not be deleted right now. Please try again in a moment.',
  )
}

/** User admin signs with the runtime role (service_role), so it exists on the server only. */
export function createAccounts(config: ServerConfig): Accounts {
  return {
    async delete(userId, proof) {
      const admin = createServerAdmin({ baseUrl: `${config.backendUrl.replace(/\/$/, '')}/auth` })
      if ('password' in proof) {
        const found = await admin.getUser({ id: userId })
        const email = found.data?.user?.email
        if (found.error || !email) throw unavailable(found.error)

        const { data, error } = await createClient(
          config.backendUrl,
          config.publishableKey,
        ).auth.signIn.email({ email, password: proof.password })
        if (error?.code === 'INVALID_EMAIL_OR_PASSWORD') return false
        if (error || data.user?.id !== userId) throw unavailable(error)
      } else {
        const { data, error } = await admin.listUserSessions({ userId, limit: 1000 })
        if (error) throw unavailable(error)
        if (!isFreshSignIn(data.sessions, proof.sessionId, Date.now())) return false
      }

      const gone = await admin.deleteUser({ userId })
      if (gone.error) throw unavailable(gone.error)
      return true
    },
  }
}
