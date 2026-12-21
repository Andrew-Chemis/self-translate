import { useEffect, useRef, type RefObject } from 'react'

/** False once the component has left, so a slow answer is dropped and does not scroll or record. */
export function useAlive(): RefObject<boolean> {
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  return alive
}
