import { useRef } from 'react'
import { useDockHeight } from '../lib/useDockHeight.ts'
import { StatusLine } from './StatusLine.tsx'

/** A bar docked above the tab bar; its height is kept clear at the end of the page. */
export function ActionBar({
  status,
  children,
}: {
  status: React.ReactNode
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDockHeight(ref)
  return (
    <>
      {/* A fieldset brings its own border and min-width; this is only a named group of buttons. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div ref={ref} className="actionbar" role="group" aria-label="Grade this phrase">
        <div className="actionbar-inner">
          <StatusLine>{status}</StatusLine>
          <div className="actionbar-buttons">{children}</div>
        </div>
      </div>
    </>
  )
}
