import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { SCRIPT_KEY, loadScript, type Script } from './script.ts'
import { SPEED_KEY, loadSpeed, type SpeedMode } from './speed.ts'

export interface Prefs {
  speed: SpeedMode
  script: Script
  setSpeed: (next: SpeedMode) => void
  setScript: (next: Script) => void
}

const noop = () => {}
const PrefsContext = createContext<Prefs>({
  speed: 'normal',
  script: 'kanji',
  setSpeed: noop,
  setScript: noop,
})

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // storage can be unavailable in private mode
  }
}

function safeStorage(): Storage | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Speed and script, remembered on this device only. */
export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [speed, setSpeedState] = useState<SpeedMode>(() => loadSpeed(safeStorage()))
  const [script, setScriptState] = useState<Script>(() => loadScript(safeStorage()))
  const setSpeed = useCallback((next: SpeedMode) => {
    setSpeedState(next)
    store(SPEED_KEY, next)
  }, [])
  const setScript = useCallback((next: Script) => {
    setScriptState(next)
    store(SCRIPT_KEY, next)
  }, [])
  const value = useMemo(
    () => ({ speed, script, setSpeed, setScript }),
    [speed, script, setSpeed, setScript],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs(): Prefs {
  return useContext(PrefsContext)
}
