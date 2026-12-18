import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { DIFFICULTY_KEY, isDifficulty, type Difficulty } from '../../shared/phrases.ts'
import { SCRIPT_KEY, isScript, type Script } from './script.ts'
import { SPEED_KEY, isSpeed, type SpeedMode } from './speed.ts'
import { loadEnum, saveItem } from './storage.ts'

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

/** Speed, script and sample difficulty, remembered on this device only. */
export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [speed, setSpeedState] = useState<SpeedMode>(() => loadEnum(SPEED_KEY, isSpeed, 'normal'))
  const [script, setScriptState] = useState<Script>(() => loadEnum(SCRIPT_KEY, isScript, 'kanji'))
  const [difficulty, setDifficultyState] = useState<Difficulty>(() =>
    loadEnum(DIFFICULTY_KEY, isDifficulty, 'beginner'),
  )
  const setSpeed = useCallback((next: SpeedMode) => {
    setSpeedState(next)
    saveItem(SPEED_KEY, next)
  }, [])
  const setScript = useCallback((next: Script) => {
    setScriptState(next)
    saveItem(SCRIPT_KEY, next)
  }, [])
  const setDifficulty = useCallback((next: Difficulty) => {
    setDifficultyState(next)
    saveItem(DIFFICULTY_KEY, next)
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
