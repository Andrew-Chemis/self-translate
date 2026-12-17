import { useEffect, useMemo, useRef, useState } from 'react'
import { spanAt } from '../../shared/align.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import { Canceller, buildUpSteps, runBuildUp } from '../lib/buildup.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { recordPractice } from '../lib/phrases.ts'
import { playInMode, speedRate, type SpeedMode } from '../lib/speed.ts'
import type { SayItGrade } from '../../shared/grade.ts'
import { PhraseCard, type PhraseMode } from './PhraseCard.tsx'
import { SayIt } from './SayIt.tsx'
import { AttemptRecorder } from './AttemptRecorder.tsx'
import { ResultCard, type BuildState } from './ResultCard.tsx'

export interface PhraseSessionProps {
  english: string
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  getAudio: () => Promise<string>
  audioFailed?: { busy: boolean; onRetry: () => void; error?: string }
  /** A saved phrase: finishing Build up or playing Compare counts as a practice. */
  practiceId?: string
  onPracticed?: () => void
  /** Scroll to the sentence and focus it when the result appears. */
  focusOnMount?: boolean
  footer?: React.ReactNode
  /** True on Try it and for a signed-out visitor: the attempt check stores nothing. */
  anonymous?: boolean
  /** Review opens each phrase on Say it. */
  initialMode?: PhraseMode
  /** In Review the docked bar grades the phrase, so Say it only suggests a grade. */
  reviewMode?: boolean
  onSayItGraded?: (grade: SayItGrade) => void
}

/** One phrase: the result card plus the repeat-and-compare recorder, sharing one audio player. */
export function PhraseSession(props: PhraseSessionProps) {
  const {
    getAudio,
    timings,
    practiceId,
    onPracticed,
    anonymous = false,
    initialMode = 'learn',
    reviewMode = false,
    onSayItGraded,
    english,
    focusOnMount,
    ...card
  } = props
  const { speed, script, setSpeed, setScript } = usePrefs()
  const [mode, setMode] = useState<PhraseMode>(initialMode)
  const [buildDone, setBuildDone] = useState(false)
  const audioRef = useRef<PhraseAudio | null>(null)
  const cancelRef = useRef<Canceller | null>(null)
  const timingsRef = useRef(timings)
  const speedRef = useRef<SpeedMode>(speed)
  const manualRef = useRef(false)
  const practicedRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [activeWord, setActiveWord] = useState(-1)
  const [build, setBuild] = useState<BuildState | null>(null)
  const [manualBuild, setManualBuild] = useState(false)
  const [audioError, setAudioError] = useState('')
  const hasSteps = useMemo(
    () => (timings ? buildUpSteps(timings.chunks).length > 0 : false),
    [timings],
  )

  useEffect(() => {
    timingsRef.current = timings
  }, [timings])
  useEffect(() => {
    speedRef.current = speed
  }, [speed])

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
    setPlaying(false)
    setBuild(null)
    setAudioError(audioErrorMessage(err))
  }

  const endBuild = () => {
    cancelRef.current?.cancel()
    cancelRef.current = null
    setBuild(null)
    setBuildDone(false)
  }

  // One practice per phrase per visit, so replaying Compare does not inflate the count.
  const practised = () => {
    if (!practiceId || practicedRef.current) return
    practicedRef.current = true
    recordPractice(practiceId)
      .then(() => onPracticed?.())
      .catch(() => {
        practicedRef.current = false
      })
  }

  // Choosing a speed, or tapping the active one, plays the whole sentence at once.
  // That replaces whatever was playing, so changing speed mid-play restarts.
  const chooseSpeed = async (next: SpeedMode) => {
    const player = audio()
    speedRef.current = next
    setSpeed(next)
    endBuild()
    setAudioError('')
    setPlaying(true)
    try {
      const end = await playInMode(player, next, null)
      if (end !== 'stopped') setPlaying(false)
    } catch (err) {
      fail(err)
    }
  }

  const playSpanOf = async (index: number, kind: 'words' | 'chunks') => {
    const span = timings?.[kind][index]
    const player = audio()
    if (!span) return
    endBuild()
    setPlaying(false)
    setAudioError('')
    try {
      await playInMode(player, speedRef.current, { span, kind })
    } catch (err) {
      fail(err)
    }
  }

  const startBuild = () => {
    const player = audio()
    const steps = timings ? buildUpSteps(timings.chunks, speedRate(speedRef.current)) : []
    if (steps.length === 0) return
    endBuild()
    setPlaying(false)
    setAudioError('')
    const cancel = new Canceller()
    cancelRef.current = cancel
    runBuildUp({
      steps,
      play: (span) => playInMode(player, speedRef.current, { span, kind: 'chunks' }),
      cancel,
      manual: () => manualRef.current,
      onStep: (step, phase) => {
        const s = step === null ? undefined : steps[step]
        setBuild(
          s && phase
            ? { step: step as number, total: steps.length, phase, from: s.from, to: s.to }
            : null,
        )
      },
    })
      .then((result) => {
        if (result === 'done') {
          setBuildDone(true)
          practised()
        }
      })
      .catch(fail)
  }

  const stopBuild = () => {
    endBuild()
    audioRef.current?.stop()
  }

  return (
    <PhraseCard
      english={english}
      targetLang={props.targetLang}
      mode={mode}
      onMode={setMode}
      script={script}
      onScript={setScript}
      scrollOnMount={focusOnMount}
    >
      {mode === 'say' ? (
        <SayIt
          english={english}
          targetLang={props.targetLang}
          translation={props.translation}
          anonymous={anonymous}
          savedId={practiceId}
          reviewMode={reviewMode}
          onSeeAnswer={() => setMode('learn')}
          onGraded={onSayItGraded}
        />
      ) : (
        <>
          <ResultCard
            {...card}
            focusOnMount={focusOnMount}
            timings={timings}
            speed={speed}
            script={script}
            playing={playing}
            activeWord={activeWord}
            build={hasSteps ? build : null}
            buildDone={buildDone}
            manualBuild={manualBuild}
            audioError={audioError}
            onSpeed={(m) => void chooseSpeed(m)}
            onPlayWord={(i) => void playSpanOf(i, 'words')}
            onPlayChunk={(i) => void playSpanOf(i, 'chunks')}
            onBuildUp={startBuild}
            onStopBuild={stopBuild}
            onManualBuild={(manual) => {
              manualRef.current = manual
              setManualBuild(manual)
            }}
            onRepeatStep={() => cancelRef.current?.again()}
            onNextStep={() => cancelRef.current?.proceed()}
            aside={
              <AttemptRecorder
                getTarget={audio}
                getRate={() => speedRate(speedRef.current)}
                onCompare={practised}
                check={{
                  lang: props.targetLang,
                  target: props.translation,
                  anonymous,
                  savedId: practiceId,
                }}
              />
            }
          />
        </>
      )}
    </PhraseCard>
  )
}
