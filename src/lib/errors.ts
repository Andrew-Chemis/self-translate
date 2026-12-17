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
  if (/duplicate key|23505/.test(text)) return 'That already exists.'
  return 'Something went wrong. Please try again.'
}
