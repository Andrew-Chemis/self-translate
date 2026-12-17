import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { DIFFICULTY_KEY, loadDifficulty, type Difficulty } from '../../shared/phrases.ts'
import { SCRIPT_KEY, loadScript, type Script } from './script.ts'
import { SPEED_KEY, loadSpeed, type SpeedMode } from './speed.ts'

export interface Prefs {
  speed: SpeedMode
  script: Script
  difficulty: Difficulty
  setSpeed: (next: SpeedMode) => void
  setScript: (next: Script) => void
  setDifficulty: (next: Difficulty) => void
}

const noop = () => {}
const PrefsContext = createContext<Prefs>({
  speed: 'normal',
  script: 'kanji',
  difficulty: 'beginner',
  setSpeed: noop,
  setScript: noop,
  setDifficulty: noop,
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

/** Speed, script and sample difficulty, remembered on this device only. */
export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [speed, setSpeedState] = useState<SpeedMode>(() => loadSpeed(safeStorage()))
  const [script, setScriptState] = useState<Script>(() => loadScript(safeStorage()))
  const [difficulty, setDifficultyState] = useState<Difficulty>(() => loadDifficulty(safeStorage()))
  const setSpeed = useCallback((next: SpeedMode) => {
    setSpeedState(next)
    store(SPEED_KEY, next)
  }, [])
  const setScript = useCallback((next: Script) => {
    setScriptState(next)
    store(SCRIPT_KEY, next)
  }, [])
  const setDifficulty = useCallback((next: Difficulty) => {
    setDifficultyState(next)
    store(DIFFICULTY_KEY, next)
  }, [])
  const value = useMemo(
    () => ({ speed, script, difficulty, setSpeed, setScript, setDifficulty }),
    [speed, script, difficulty, setSpeed, setScript, setDifficulty],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs(): Prefs {
  return useContext(PrefsContext)
}
