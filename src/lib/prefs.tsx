import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { DIFFICULTY_KEY, isDifficulty, type Difficulty } from '../../shared/phrases.ts'
import { SCRIPT_KEY, isScript, type Script } from '../../shared/script.ts'
import { SPEED_KEY, isSpeed, type SpeedMode } from './speed.ts'
import { loadEnum, saveItem } from './storage.ts'

/** Which way the Speak screen goes: an English sentence, or one already in the target language. */
export type Direction = 'english' | 'target'
const DIRECTION_KEY = 'self-translate.direction'
const isDirection = (value: unknown): value is Direction =>
  value === 'english' || value === 'target'

interface Prefs {
  direction: Direction
  setDirection: (next: Direction) => void
  speed: SpeedMode
  script: Script
  difficulty: Difficulty
  setSpeed: (next: SpeedMode) => void
  setScript: (next: Script) => void
  setDifficulty: (next: Difficulty) => void
}

const noop = () => {}
const PrefsContext = createContext<Prefs>({
  direction: 'english',
  setDirection: noop,
  speed: 'normal',
  script: 'kanji',
  difficulty: 'beginner',
  setSpeed: noop,
  setScript: noop,
  setDifficulty: noop,
})

/** Direction, speed, script and sample difficulty, remembered on this device only. */
export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [speed, setSpeedState] = useState<SpeedMode>(() => loadEnum(SPEED_KEY, isSpeed, 'normal'))
  const [script, setScriptState] = useState<Script>(() => loadEnum(SCRIPT_KEY, isScript, 'kanji'))
  const [difficulty, setDifficultyState] = useState<Difficulty>(() =>
    loadEnum(DIFFICULTY_KEY, isDifficulty, 'beginner'),
  )
  const [direction, setDirectionState] = useState<Direction>(() =>
    loadEnum(DIRECTION_KEY, isDirection, 'english'),
  )
  const setDirection = useCallback((next: Direction) => {
    setDirectionState(next)
    saveItem(DIRECTION_KEY, next)
  }, [])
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
    () => ({
      direction,
      speed,
      script,
      difficulty,
      setDirection,
      setSpeed,
      setScript,
      setDifficulty,
    }),
    [direction, speed, script, difficulty, setDirection, setSpeed, setScript, setDifficulty],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs(): Prefs {
  return useContext(PrefsContext)
}
