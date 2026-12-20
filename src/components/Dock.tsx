import { useRef } from 'react'
import { useDockHeight } from '../lib/useDockHeight.ts'

/**
 * Below the desktop breakpoint the children sit in a bar fixed above the tab bar, and its
 * measured height goes to --dock-h so the page can scroll past it. From 900 px up they are
 * inline. `off` drops the dock for a moment, such as while a text field is open.
 */
export function Dock({
  label,
  off = false,
  docked = true,
  children,
}: {
  label: string
  /** False where another bar holds the place: the children stay inline at every width. */
  docked?: boolean
  off?: boolean
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useDockHeight(ref)

  if (!docked) return <>{children}</>
  return (
    <>
      {/* A fieldset brings its own border and min-width; this is only a named group of controls. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div ref={ref} className={off ? 'dock dock-off' : 'dock'} role="group" aria-label={label}>
        <div className="dock-inner">{children}</div>
      </div>
    </>
  )
}
