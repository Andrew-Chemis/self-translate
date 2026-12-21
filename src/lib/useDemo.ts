import { useEffect, useRef, useState } from 'react'
import type { LangCode } from '../../shared/languages.ts'
import { PhraseAudio, audioErrorMessage } from './audio.ts'
import { Canceller, buildUpSteps, runBuildUp, type BuildState } from './buildup.ts'
import { DEMOS } from './demo.ts'

async function demoAudio(lang: LangCode): Promise<string> {
  const res = await fetch(`/demo/${lang}.mp3`)
  if (!res.ok) throw new Error(`demo audio answered ${res.status}`)
  return btoa(String.fromCharCode(...new Uint8Array(await res.arrayBuffer())))
}

/**
 * Plays the landing page's sentence: built up from its last piece, or one piece at a time.
 * `muted` while the microphone is in use, so the demo is never heard as the visitor's sentence.
 */
export function useDemo(lang: LangCode, shown: boolean, muted: boolean) {
  const [build, setBuild] = useState<BuildState | null>(null)
  /** The piece a tap is playing, or -1. */
  const [sounding, setSounding] = useState(-1)
  const [error, setError] = useState('')
  const audioRef = useRef<PhraseAudio | null>(null)
  const cancelRef = useRef<Canceller | null>(null)
  const { pieces } = DEMOS[lang]

  const stop = () => {
    cancelRef.current?.cancel()
    cancelRef.current = null
    audioRef.current?.stop()
    setBuild(null)
    setSounding(-1)
  }

  // Another language is another recording, and an opened phrase has its own, so this one stops.
  /* oxlint-disable react/exhaustive-effect-dependencies -- each change drops the player */
  useEffect(
    () => () => {
      cancelRef.current?.cancel()
      cancelRef.current = null
      audioRef.current?.dispose()
      audioRef.current = null
      setBuild(null)
      setSounding(-1)
      setError('')
    },
    [lang, shown],
  )
  /* oxlint-enable react/exhaustive-effect-dependencies */

  // Created inside the tap, so the gesture unlocks the one element.
  const audio = (): PhraseAudio => {
    if (!audioRef.current) {
      audioRef.current = new PhraseAudio(() => demoAudio(lang))
      audioRef.current.unlock()
    }
    return audioRef.current
  }

  const start = () => {
    const player = audio()
    stop()
    setError('')
    const cancel = new Canceller()
    cancelRef.current = cancel
    runBuildUp({
      steps: buildUpSteps(pieces.map((p) => p.span)),
      play: (span) => player.playSpan(span, 1),
      cancel,
      onStep: (state) => cancelRef.current === cancel && setBuild(state),
    }).catch((err: unknown) => {
      stop()
      setError(audioErrorMessage(err))
    })
  }

  const playPiece = async (index: number) => {
    const span = pieces[index]?.span
    const player = audio()
    if (!span) return
    stop()
    setError('')
    setSounding(index)
    try {
      const end = await player.playSpan(span, 1)
      if (end !== 'stopped') setSounding(-1)
    } catch (err) {
      setSounding(-1)
      setError(audioErrorMessage(err))
    }
  }

  return { muted, build, sounding, error, start, stop, playPiece }
}

export type DemoPlayer = ReturnType<typeof useDemo>
