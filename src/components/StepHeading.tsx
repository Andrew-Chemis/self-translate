import { useEffect, useRef } from 'react'

/** A heading that takes focus as it appears, so a new step is announced. Key it by its step. */
export function StepHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement | null>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return (
    <h3 className="step" ref={ref} tabIndex={-1}>
      {children}
    </h3>
  )
}
