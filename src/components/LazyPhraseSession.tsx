import { Suspense, lazy } from 'react'
import { Notice } from './Notice.tsx'
import { Skeleton } from './Skeleton.tsx'
import type { PhraseSession as Session } from './PhraseSession.tsx'

const LoadFailed = () => (
  <Notice kind="error" onRetry={() => window.location.reload()} retryLabel="Reload">
    This part of the app could not be loaded. Check your connection and reload.
  </Notice>
)

const load = () => import('./PhraseSession.tsx')
// Offline, or after a deploy replaced the file, the page says so instead of going blank.
const Loaded = lazy<typeof Session>(() =>
  load().then(
    (m) => ({ default: m.PhraseSession }),
    () => ({ default: LoadFailed }),
  ),
)

/** Fetches the phrase card's code ahead of the first tap. */
export const preloadPhraseSession = (): void => void load().catch(() => {})

/** The phrase card, kept out of the first load because no first screen shows it. */
export function LazyPhraseSession(props: React.ComponentProps<typeof Session>) {
  return (
    <Suspense fallback={<Skeleton lines={6} reserve="26rem" />}>
      <Loaded {...props} />
    </Suspense>
  )
}
