import { useSyncExternalStore } from 'react'

/** The width at which the two-column layout in `styles.css` starts. */
const query = () => window.matchMedia?.('(min-width: 900px)')

function subscribe(onChange: () => void) {
  const q = query()
  q?.addEventListener('change', onChange)
  return () => q?.removeEventListener('change', onChange)
}

export const useWide = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => query()?.matches ?? false,
    () => false,
  )
