import { backend, backendUrl } from './backend.ts'

export const MIN_PASSWORD_LENGTH = 8

interface DeleteRequest {
  baseUrl: string
  token: string
  /** The app's own origin; it must be on the backend's trusted origins. */
  origin: string
  fetchFn?: typeof fetch
}

/**
 * Asks the backend to delete the signed-in account. It emails a confirmation link; the
 * account and its rows go only when that link is opened (backend-users: user.deleteUser).
 * TODO(verify-gen3): the request body (callbackURL) and the bearer-token authentication of
 * POST /auth/delete-user are not spelled out in the docs.
 */
export async function postDeleteUser(req: DeleteRequest): Promise<void> {
  const send = req.fetchFn ?? fetch
  let res: Response
  try {
    res = await send(`${req.baseUrl.replace(/\/$/, '')}/auth/delete-user`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${req.token}` },
      body: JSON.stringify({ callbackURL: req.origin }),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection.')
  }
  if (res.ok) return
  const body = (await res.json().catch(() => null)) as { code?: string } | null
  if (res.status === 429 || body?.code === 'over_request_rate_limit') {
    throw new Error('Too many attempts. Wait a minute and try again.')
  }
  if (res.status === 403 && body?.code === 'SESSION_NOT_FRESH') {
    throw new Error('For safety, sign out and sign in again, then delete your account.')
  }
  throw new Error(`Could not start account deletion (error ${res.status}).`)
}

export async function requestAccountDeletion(): Promise<void> {
  const res = await backend().auth.token()
  const token = res.data?.token
  if (!token) throw new Error('Your session has expired. Please sign in again.')
  await postDeleteUser({ baseUrl: backendUrl(), token, origin: window.location.origin })
}

/** The reset link lands on the home address: the host answers 404 for any path that is not a file. */
export function resetRedirectUrl(origin: string): string {
  return `${origin}/?reset=1`
}

export function isResetLink(search: string): boolean {
  return new URLSearchParams(search).has('reset')
}

export interface AuthError {
  code?: string
  message?: string
  retryAfter?: number
}

/** Plain-language text for the error codes the auth docs list. */
export function authErrorMessage(error: AuthError, fallback: string): string {
  switch (error.code) {
    case 'EMAIL_NOT_VERIFIED':
      return 'Verify your email first. We just sent a new link; check your inbox.'
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Wrong email or password.'
    case 'INVALID_PASSWORD':
      return 'That current password is not right.'
    case 'PASSWORD_TOO_SHORT':
      return `Choose a longer password (at least ${MIN_PASSWORD_LENGTH} characters).`
    case 'INVALID_TOKEN':
      return 'This reset link has expired or was already used. Request a new one.'
    case 'INVALID_REDIRECT_URL':
      return 'The reset link could not be sent from this address.'
    case 'over_request_rate_limit':
      return `Too many attempts. Wait ${error.retryAfter ?? 60} seconds and try again.`
    default:
      return error.message || fallback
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
