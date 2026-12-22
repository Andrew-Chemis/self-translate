import { useEffect } from 'react'
import { useLatest } from './useLatest.ts'

/** What Back closes, the most recently opened last. */
const open: Array<() => void> = []

/** One history entry stands for everything open. It outlives a screen closed on the page, so the next one reuses it. */
const guard = () => {
  if (!window.history.state?.open) window.history.pushState({ open: true }, '')
}

const onPop = () => {
  // Read before closing: what lies under the closed screen still needs an entry of its own.
  if (open.length > 1) guard()
  open.at(-1)?.()
}

/** While `active`, the browser's Back button or gesture runs `onBack` instead of leaving the app. */
export function useBrowserBack(onBack: () => void, active = true) {
  const latest = useLatest(onBack)
  useEffect(() => {
    if (!active) return
    const close = () => latest.current()
    if (open.push(close) === 1) window.addEventListener('popstate', onPop)
    guard()
    return () => {
      open.splice(open.indexOf(close), 1)
      if (open.length === 0) window.removeEventListener('popstate', onPop)
    }
  }, [active, latest])
}
