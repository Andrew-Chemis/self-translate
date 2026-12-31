import { useEffect, useRef, useState } from 'react'
import { spanAt } from '../../shared/align.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import {
  Canceller,
  buildStatus,
  buildUpSteps,
  runBuildUp,
  type BuildState,
} from '../lib/buildup.ts'
import { createPlayback } from '../lib/playback.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { useLatest } from '../lib/useLatest.ts'
import { recordPractice } from '../lib/phrases.ts'
import { playInMode, speedRate, type SpeedMode } from '../lib/speed.ts'
import type { SayItGrade } from '../../shared/grade.ts'
import { PhraseCard, type PhraseMode } from './PhraseCard.tsx'
import { SayIt } from './SayIt.tsx'
import { AttemptRecorder } from './AttemptRecorder.tsx'
import { ResultCard, type AudioFailure } from './ResultCard.tsx'

interface PhraseSessionProps {
  english: string
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  getAudio: () => Promise<string>
  audioFailed?: AudioFailure | undefined
  /** A sample phrase's id: a visitor's progress on it is kept on this device. */
  learnKey?: string | undefined
  /** A saved phrase: finishing Build up or playing Compare counts as a practice. */
  practiceId?: string | undefined
  onPracticed?: () => void
  /** Scroll to the sentence and focus it when the result appears. */
  focusOnMount?: boolean | undefined
  footer?: React.ReactNode
  /** True on a sample and for a signed-out visitor: the attempt check stores nothing. */
  anonymous?: boolean
  /** Review opens each phrase on Say it. */
  initialMode?: PhraseMode
  /** In Review the docked bar grades the phrase, so Say it only suggests a grade. */
  reviewMode?: boolean
  onSayItGraded?: (grade: SayItGrade) => void
  /** In Review, the learner looked at the answer. */
  onAnswerSeen?: () => void
  /** Shows the card's back chevron, which returns to the composer or the sample list. */
  onBack?: () => void
  /** Leaves for a new sentence once this one is right; `onBack` where absent. */
  onNext?: () => void
}

/** One phrase: the result card plus the repeat-and-compare recorder, sharing one audio player. */
export function PhraseSession(props: PhraseSessionProps) {
  const {
    getAudio,
    timings,
    practiceId,
    learnKey,
    onPracticed,
    anonymous = false,
    initialMode = 'learn',
    reviewMode = false,
    onSayItGraded,
    onAnswerSeen,
    english,
    focusOnMount,
    onBack,
    onNext = onBack,
    ...card
  } = props
  const { speed, script, setSpeed, setScript } = usePrefs()
  const [mode, setMode] = useState<PhraseMode>(initialMode)
  const [buildDone, setBuildDone] = useState(false)
  const audioRef = useRef<PhraseAudio | null>(null)
  const cancelRef = useRef<Canceller | null>(null)
  const timingsRef = useLatest(timings)
  const speedRef = useLatest<SpeedMode>(speed)
  const practicedRef = useRef(false)
  // Ticks and the playing flag change many times a second; only the parts that show them subscribe.
  const [playback] = useState(createPlayback)
  const [build, setBuild] = useState<BuildState | null>(null)
  const [manualBuild, setManualBuild] = useState(false)
  const manualRef = useLatest(manualBuild)
  const [audioError, setAudioError] = useState('')
  const { targetLang } = props
  const latestPhrase = useLatest({ translation: props.translation, getAudio })

  // A visitor's sample phrase joins the device's deck, so a later session can return to it.
  useEffect(() => {
    if (!anonymous || !learnKey) return
    const { translation, getAudio: audioOf } = latestPhrase.current
    void import('../lib/learn.ts')
      .then((learn) =>
        learn.rememberPhrase({
          key: learnKey,
          lang: targetLang,
          english,
          translation,
          timings: timingsRef.current,
          getAudio: audioOf,
        }),
      )
      .catch(() => {})
  }, [anonymous, learnKey, targetLang, english, latestPhrase, timingsRef])

  // Created on first use, inside a tap, so the one element is unlocked by the gesture.
  const audio = (): PhraseAudio => {
    if (!audioRef.current) {
      const created = new PhraseAudio(getAudio)
      created.setOnTick((ms) => {
        const words = timingsRef.current?.words
        playback.set({ activeWord: ms === null || !words ? -1 : spanAt(words, ms) })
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
    playback.set({ playing: false })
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
  const practiced = () => {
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
    setSpeed(next)
    endBuild()
    setAudioError('')
    playback.set({ playing: true })
    try {
      const end = await playInMode(player, next, null)
      if (end !== 'stopped') playback.set({ playing: false })
    } catch (err) {
      fail(err)
    }
  }

  const playSpanOf = async (index: number, kind: 'words' | 'chunks') => {
    const span = timings?.[kind][index]
    const player = audio()
    if (!span) return
    endBuild()
    playback.set({ playing: false })
    setAudioError('')
    try {
      await playInMode(player, speedRef.current, { span, kind })
    } catch (err) {
      fail(err)
    }
  }

  const startBuild = (minFrom = 0) => {
    const player = audio()
    const steps = timings ? buildUpSteps(timings.chunks, speedRate(speedRef.current), minFrom) : []
    if (steps.length === 0) return
    endBuild()
    playback.set({ playing: false })
    setAudioError('')
    const cancel = new Canceller()
    cancelRef.current = cancel
    runBuildUp({
      steps,
      play: (span) => playInMode(player, speedRef.current, { span, kind: 'chunks' }),
      cancel,
      manual: () => manualRef.current,
      onStep: setBuild,
    })
      .then((result) => {
        if (result === 'done') {
          setBuildDone(true)
          practiced()
        }
      })
      .catch(fail)
  }

  const stopBuild = () => {
    endBuild()
    audioRef.current?.stop()
  }

  // Nothing the app plays may run into a recording or into the other mode.
  const quiet = () => {
    audioRef.current?.stop()
    playback.set({ playing: false })
  }
  const changeMode = (next: PhraseMode) => {
    endBuild()
    quiet()
    if (next === 'learn') onAnswerSeen?.()
    setMode(next)
  }

  const hasSteps = timings ? buildUpSteps(timings.chunks).length > 0 : false

  return (
    <PhraseCard
      english={english}
      targetLang={props.targetLang}
      mode={mode}
      onMode={changeMode}
      script={script}
      onScript={setScript}
      scrollOnMount={focusOnMount}
      onBack={onBack}
    >
      {mode === 'say' ? (
        <SayIt
          english={english}
          targetLang={props.targetLang}
          translation={props.translation}
          anonymous={anonymous}
          savedId={practiceId}
          reviewMode={reviewMode}
          timings={timings}
          getTarget={audio}
          learnKey={practiceId ?? learnKey}
          {...(hasSteps
            ? {
                onBuildFrom: (chunk: number) => {
                  setMode('learn')
                  startBuild(chunk)
                },
              }
            : {})}
          onSeeAnswer={() => changeMode('learn')}
          onNext={onNext}
          onGraded={onSayItGraded}
          onRecord={quiet}
        />
      ) : (
        <ResultCard
          {...card}
          focusOnMount={focusOnMount}
          timings={timings}
          speed={speed}
          script={script}
          playback={playback}
          build={{
            state: hasSteps ? build : null,
            done: buildDone,
            manual: manualBuild,
            onStart: () => startBuild(),
            onStop: stopBuild,
            onManual: setManualBuild,
            onRepeatStep: () => cancelRef.current?.again(),
            onNextStep: () => cancelRef.current?.proceed(),
          }}
          audioError={audioError}
          onSpeed={(m) => void chooseSpeed(m)}
          onPlayWord={(i) => void playSpanOf(i, 'words')}
          onPlayChunk={(i) => void playSpanOf(i, 'chunks')}
          aside={
            <AttemptRecorder
              getTarget={audio}
              getRate={() => speedRate(speedRef.current)}
              onCompare={practiced}
              onRecord={quiet}
              dock={!reviewMode}
              buildCue={buildStatus(build, buildDone)}
              building={build !== null}
              lang={props.targetLang}
              onSayIt={() => changeMode('say')}
            />
          }
        />
      )}
    </PhraseCard>
  )
}
