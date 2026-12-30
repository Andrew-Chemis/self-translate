import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { ServerConfig } from '../config.ts'
import { ApiError, logProviderError } from '../errors.ts'

export interface Accounts {
  /**
   * Deletes an account when the password is its own; false when it is not. Every saved row goes with
   * it, because each owner column cascades from the user.
   */
  delete(userId: string, password: string): Promise<boolean>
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
    async delete(userId, password) {
      const admin = createServerAdmin({ baseUrl: `${config.backendUrl.replace(/\/$/, '')}/auth` })
      const found = await admin.getUser({ id: userId })
      const email = found.data?.user?.email
      if (found.error || !email) throw unavailable(found.error)

      const { data, error } = await createClient(
        config.backendUrl,
        config.publishableKey,
      ).auth.signIn.email({ email, password })
      if (error?.code === 'INVALID_EMAIL_OR_PASSWORD') return false
      if (error || data.user?.id !== userId) throw unavailable(error)

      const gone = await admin.deleteUser({ userId })
      if (gone.error) throw unavailable(gone.error)
      return true
    },
  }
}
