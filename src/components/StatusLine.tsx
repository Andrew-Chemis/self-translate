/**
 * One line of status text that is always in the document, so text appearing or clearing never
 * moves what is below it. Keep the text short: it must fit on one line.
 */
export function StatusLine({
  children,
  live = true,
  className,
}: {
  children?: React.ReactNode
  live?: boolean
  className?: string
}) {
  return (
    <p
      className={`status-line muted small ${className ?? ''}`.trim()}
      role={live ? 'status' : undefined}
      aria-live={live ? 'polite' : undefined}
    >
      {children}
    </p>
  )
}
