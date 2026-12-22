/** A message in the flow: info, error, or error with a retry button. Raw provider text never goes here. */
export function Notice({
  kind = 'info',
  children,
  onRetry,
  retryLabel = 'Try again',
}: {
  kind?: 'info' | 'error'
  children: React.ReactNode
  onRetry?: (() => void) | undefined
  retryLabel?: string
}) {
  return (
    <div className={kind === 'error' ? 'notice-box error-box' : 'notice-box'}>
      <p
        role={kind === 'error' ? 'alert' : 'status'}
        className={kind === 'error' ? 'error' : 'notice'}
      >
        {children}
      </p>
      {onRetry && (
        <button className="btn small" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}
