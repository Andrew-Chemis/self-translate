import { Component, type ReactNode } from 'react'
import { Notice } from './Notice.tsx'

/**
 * Screens load on first visit, so one can fail to arrive: the learner is offline, or a deploy
 * replaced its file while the page was open. Without this the whole app would go blank. A reload
 * is the way out, because the browser remembers a failed module.
 */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <Notice kind="error" onRetry={() => window.location.reload()} retryLabel="Reload">
        This screen could not be opened. Check your connection and reload.
      </Notice>
    )
  }
}
