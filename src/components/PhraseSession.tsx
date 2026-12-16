import { useEffect, useRef, useState } from 'react'
import type { LangCode } from '../../shared/languages.ts'
import type { Translation } from '../../shared/types.ts'
import { PhraseAudio, SLOW_RATE, audioErrorMessage } from '../lib/audio.ts'
import { AttemptRecorder } from './AttemptRecorder.tsx'
import { ResultCard, type PlayMode } from './ResultCard.tsx'

export interface PhraseSessionProps {
  english: string
  targetLang: LangCode
  translation: Translation
  getAudio: () => Promise<string>
  footer?: React.ReactNode
}

/** One phrase: the result card plus the repeat-and-compare recorder, sharing one audio player. */
export function PhraseSession(props: PhraseSessionProps) {
  const { getAudio, ...card } = props
  const audioRef = useRef<PhraseAudio | null>(null)
  const [playing, setPlaying] = useState<PlayMode | null>(null)
  const [audioError, setAudioError] = useState('')

  // Created on first use, inside a click handler, so the element is unlocked by the gesture.
  const audio = (): PhraseAudio => {
    if (!audioRef.current) {
      const created = new PhraseAudio(getAudio)
      created.setOnEnded(() => setPlaying(null))
      audioRef.current = created
    }
    return audioRef.current
  }

  useEffect(
    () => () => {
      audioRef.current?.dispose()
      audioRef.current = null
    },
    [],
  )

  const play = async (mode: PlayMode) => {
    setAudioError('')
    setPlaying(mode)
    try {
      await audio().play(mode === 'slow' ? SLOW_RATE : 1)
    } catch (err) {
      setPlaying(null)
      setAudioError(audioErrorMessage(err))
    }
  }

  return (
    <>
      <ResultCard
        {...card}
        playing={playing}
        audioError={audioError}
        onPlay={(m) => void play(m)}
      />
      <AttemptRecorder getTarget={audio} />
    </>
  )
}
