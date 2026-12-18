import { StatusLine } from './StatusLine.tsx'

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
      {/* A fieldset brings its own border and min-width; this is only a named group of buttons. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div className="actionbar" role="group" aria-label="Grade this phrase">
        <div className="actionbar-inner">
          <StatusLine>{status}</StatusLine>
          <div className="actionbar-buttons">{children}</div>
        </div>
      </div>
    </>
  )
}
