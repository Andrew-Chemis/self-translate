import { useLayoutEffect, type RefObject } from 'react'

/**
 * While the element is a fixed bar, its measured height goes to --dock-h so the page can scroll
 * past it, footer included. Inline (a wide screen), it reserves nothing.
 */
export function useDockHeight(ref: RefObject<HTMLElement | null>, active = true): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !active) return
    const root = document.documentElement.style
    const measure = () =>
      root.setProperty(
        '--dock-h',
        getComputedStyle(el).position === 'fixed' ? `${el.offsetHeight}px` : '0px',
      )
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
      root.removeProperty('--dock-h')
    }
  }, [ref, active])
}
