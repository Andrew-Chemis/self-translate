/**
 * Scrolls an element into view, on a wide screen only as far as it needs. There is no animation for
 * people who ask for less motion.
 */
export function scrollToView(el: Element | null | undefined, block: ScrollLogicalPosition): void {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const wide = window.matchMedia?.('(min-width: 900px)').matches
  el?.scrollIntoView?.({ block: wide ? 'nearest' : block, behavior: calm ? 'auto' : 'smooth' })
}
