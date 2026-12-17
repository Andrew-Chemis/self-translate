import { useEffect, useMemo, useRef, useState } from 'react'
import { spanAt } from '../../shared/align.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import { PhraseAudio, SLOW_RATE, audioErrorMessage } from '../lib/audio.ts'
import { Canceller, buildUpSteps, runBuildUp } from '../lib/buildup.ts'
import { AttemptRecorder } from './AttemptRecorder.tsx'
import { ResultCard, type BuildState, type PlayMode } from './ResultCard.tsx'

export interface PhraseSessionProps {
  english: string
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  getAudio: () => Promise<string>
  audioFailed?: { busy: boolean; onRetry: () => void }
  footer?: React.ReactNode
}

/** One phrase: the result card plus the repeat-and-compare recorder, sharing one audio player. */
export function PhraseSession(props: PhraseSessionProps) {
  const { getAudio, timings, ...card } = props
  const audioRef = useRef<PhraseAudio | null>(null)
  const cancelRef = useRef<Canceller | null>(null)
  const timingsRef = useRef(timings)
  const [playing, setPlaying] = useState<PlayMode | null>(null)
  const [activeWord, setActiveWord] = useState(-1)
  const [build, setBuild] = useState<BuildState | null>(null)
  const [audioError, setAudioError] = useState('')
  const steps = useMemo(() => (timings ? buildUpSteps(timings.chunks) : []), [timings])

  useEffect(() => {
    timingsRef.current = timings
  }, [timings])

  // Created on first use, inside a tap, so the one element is unlocked by the gesture.
  const audio = (): PhraseAudio => {
    if (!audioRef.current) {
      const created = new PhraseAudio(getAudio)
      created.setOnTick((ms) => {
        const words = timingsRef.current?.words
        setActiveWord(ms === null || !words ? -1 : spanAt(words, ms))
      })
      created.unlock()
      audioRef.current = created
    }
    return audioRef.current
  }

  useEffect(
    () => () => {
      cancelRef.current?.cancel()
      audioRef.current?.dispose()
      audioRef.current = null
    },
    [],
  )

  const fail = (err: unknown) => {
    setPlaying(null)
    setBuild(null)
    setAudioError(audioErrorMessage(err))
  }

  const endBuild = () => {
    cancelRef.current?.cancel()
    cancelRef.current = null
    setBuild(null)
  }

  const play = async (mode: PlayMode) => {
    const player = audio()
    endBuild()
    setAudioError('')
    setPlaying(mode)
    try {
      const end = await player.playSpan(null, mode === 'slow' ? SLOW_RATE : 1)
      if (end !== 'stopped') setPlaying(null)
    } catch (err) {
      fail(err)
    }
  }

  const playSpanOf = async (index: number, kind: 'words' | 'chunks') => {
    const span = timings?.[kind][index]
    const player = audio()
    if (!span) return
    endBuild()
    setPlaying(null)
    setAudioError('')
    try {
      await player.playSpan(span, 1)
    } catch (err) {
      fail(err)
    }
  }

  const startBuild = () => {
    const player = audio()
    if (steps.length === 0) return
    endBuild()
    setPlaying(null)
    setAudioError('')
    const cancel = new Canceller()
    cancelRef.current = cancel
    runBuildUp({
      steps,
      play: (span) => player.playSpan(span, 1),
      cancel,
      onStep: (step, phase) => {
        const s = step === null ? undefined : steps[step]
        setBuild(s && phase ? { step: step as number, phase, from: s.from, to: s.to } : null)
      },
    }).catch(fail)
  }

  const stopBuild = () => {
    endBuild()
    audioRef.current?.stop()
  }

  return (
    <>
      <ResultCard
        {...card}
        timings={timings}
        playing={playing}
        activeWord={activeWord}
        build={build}
        audioError={audioError}
        onPlay={(m) => void play(m)}
        onPlayWord={(i) => void playSpanOf(i, 'words')}
        onPlayChunk={(i) => void playSpanOf(i, 'chunks')}
        onBuildUp={startBuild}
        onStopBuild={stopBuild}
      />
      <AttemptRecorder getTarget={audio} />
    </>
  )
}
