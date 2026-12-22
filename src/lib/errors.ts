import { ApiRequestError } from './api.ts'
import { RecorderError } from './recorder.ts'

const FALLBACK = 'Something went wrong. Please try again.'

/**
 * The one way to turn a thrown value into text for the screen. Errors this app raises carry
 * their own plain message; anything else (a raw provider or browser error) never reaches it.
 */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError || err instanceof RecorderError) return err.message
  return err instanceof Error && err.message ? err.message : FALLBACK
}

/** As `errorMessage`, with the way on that needs no microphone when the microphone is what failed. */
export function speechErrorMessage(err: unknown, instead: string): string {
  const micFailed = err instanceof RecorderError && err.code.startsWith('mic_')
  return micFailed ? `${err.message} ${instead}` : errorMessage(err)
}

/** The API error code, or an empty string for any other error. */
export function errorCodeOf(err: unknown): string {
  return err instanceof ApiRequestError ? err.code : ''
}

/** Plain text for a database or network error, never the raw message. */
export function friendlyMessage(
  error: { message?: string; code?: string } | null | undefined,
): string {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase()
  if (/failed to fetch|networkerror|network request|load failed|timeout|timed out/.test(text)) {
    return 'The server could not be reached. Check your connection and try again.'
  }
  if (/jwt|pgrst30|token|not authenticated|session/.test(text)) {
    return 'Your session has expired. Sign in again.'
  }
  if (/row-level security|permission denied|42501/.test(text)) {
    return 'That change is not allowed for this account.'
  }
  if (/violates check constraint|23514|too large|too long/.test(text)) {
    return 'That is too large to save.'
  }
  if (/write_conflict/.test(text)) return 'That change conflicts with what is already saved.'
  return FALLBACK
}
