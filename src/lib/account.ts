import { backend } from './backend.ts'

export const MIN_PASSWORD_LENGTH = 8

/** The reset link lands on the home address: the host answers 404 for any path that is not a file. */
export function resetRedirectUrl(origin: string): string {
  return `${origin}/?reset=1`
}

export function isResetLink(search: string): boolean {
  return new URLSearchParams(search).has('reset')
}

/** Where Google sends a learner who signed in again to delete the account. */
export function isDeleteLink(search: string): boolean {
  return new URLSearchParams(search).has('delete')
}

/** Leaves for Google's sign-in page. It comes back to `path` on this address, signed in. */
export async function continueWithGoogle(path = '/'): Promise<void> {
  const { data, error } = await backend().auth.signIn.social({
    provider: 'google',
    callbackURL: `${window.location.origin}${path}`,
  })
  if (error) throw error
  if (!data.url) throw new Error('no sign-in address')
  window.location.assign(data.url)
}

/** Whether the account has a password; someone who only ever used Google has none. */
export async function hasPassword(): Promise<boolean> {
  const { data, error } = await backend().auth.listAccounts()
  if (error) throw error
  return data.accounts.some((a) => a.providerId === 'credential')
}

export interface AuthError {
  code?: string
  /** 0 when the backend could not be reached. */
  status?: number
  message?: string
  retryAfter?: number
}

/**
 * Plain-language text for the error codes the auth docs list. Any other error reads as `fallback`:
 * the backend's own message is for logs.
 */
export function authErrorMessage(error: AuthError, fallback: string): string {
  if (error.status === 0) return 'Could not reach the server. Check your connection.'
  if (error.status === 503) {
    return 'The account service is starting up. Wait a minute and try again.'
  }
  switch (error.code) {
    case 'EMAIL_NOT_VERIFIED':
      return 'Verify your email first. We just sent a new link; check your inbox.'
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Wrong email or password.'
    case 'INVALID_PASSWORD':
      return 'That current password is not right.'
    case 'PASSWORD_TOO_SHORT':
      return `Choose a longer password (at least ${MIN_PASSWORD_LENGTH} characters).`
    case 'PASSWORD_TOO_LONG':
      return 'Choose a shorter password (at most 128 characters).'
    case 'INVALID_TOKEN':
      return 'This reset link has expired or was already used. Request a new one.'
    case 'INVALID_REDIRECT_URL':
      return 'The reset link could not be sent from this address.'
    case 'PROVIDER_NOT_FOUND':
      return 'Google sign-in is not set up here. Use your email instead.'
    case 'over_request_rate_limit':
      return `Too many attempts. Wait ${error.retryAfter ?? 60} seconds and try again.`
    default:
      return fallback
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await backend().auth.requestPasswordReset({
    email,
    redirectTo: resetRedirectUrl(window.location.origin),
  })
  if (error) throw error
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const { error } = await backend().auth.resetPassword({ token, newPassword })
  if (error) throw error
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const { error } = await backend().auth.changePassword({ currentPassword, newPassword })
  if (error) throw error
}
