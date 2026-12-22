import { Suspense, lazy } from 'react'
import { Skeleton } from './Skeleton.tsx'

const load = () => import('./PhraseSession.tsx')
// A failed load shows the reload notice of `ScreenBoundary`.
const Loaded = lazy(() => load().then((m) => ({ default: m.PhraseSession })))

/** Fetches the phrase card's code ahead of the first tap. */
export const preloadPhraseSession = (): void => void load().catch(() => {})

/** The phrase card, kept out of the first load because no first screen shows it. */
export function LazyPhraseSession(props: React.ComponentProps<typeof Loaded>) {
  return (
    <Suspense fallback={<Skeleton lines={6} reserve="26rem" />}>
      <Loaded {...props} />
    </Suspense>
  )
}
