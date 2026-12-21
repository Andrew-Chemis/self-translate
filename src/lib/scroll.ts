/** Scrolls an element into view, without the animation for people who ask for less motion. */
export function scrollToView(el: Element | null | undefined, block: ScrollLogicalPosition): void {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el?.scrollIntoView?.({ block, behavior: calm ? 'auto' : 'smooth' })
}
