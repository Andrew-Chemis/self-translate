import { useSyncExternalStore } from 'react'

export interface PlaybackState {
  /** The whole sentence is playing from a speed button. */
  playing: boolean
  /** Index of the gloss entry sounding now, or -1. */
  activeWord: number
}

/**
 * Playback state that changes many times a second while audio plays. It lives outside React state
 * so that only the few components that show it re-render on each tick, not the whole phrase card.
 */
export function createPlayback() {
  let state: PlaybackState = { playing: false, activeWord: -1 }
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(patch: Partial<PlaybackState>) {
      const next = { ...state, ...patch }
      if (next.playing === state.playing && next.activeWord === state.activeWord) return
      state = next
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type Playback = ReturnType<typeof createPlayback>

/** Reads a primitive slice of the playback state; the component re-renders when it changes. */
export function usePlayback<T extends string | number | boolean>(
  playback: Playback,
  select: (state: PlaybackState) => T,
): T {
  return useSyncExternalStore(playback.subscribe, () => select(playback.get()))
}
