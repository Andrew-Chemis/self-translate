/** A bar docked above the tab bar, with a spacer so the page can still scroll past it. */
export function ActionBar({
  status,
  children,
}: {
  status: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <>
      <div className="actionbar-spacer" aria-hidden="true" />
      <div className="actionbar" role="group" aria-label="Grade this phrase">
        <div className="actionbar-inner">
          <p className="status-line muted small" role="status" aria-live="polite">
            {status}
          </p>
          <div className="actionbar-buttons">{children}</div>
        </div>
      </div>
    </>
  )
}
