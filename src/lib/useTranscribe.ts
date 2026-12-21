import { useEffect, useRef, useState } from 'react'
import { MAX_RECORD_SECONDS } from '../../shared/languages.ts'
import { getTranscribeUrl } from './api.ts'
import { TranscribeRecorder, warmRecorder } from './recorder.ts'

/** `working` is the caller's own step after the recording (translating, checking). */
export type TranscribePhase = 'idle' | 'connecting' | 'recording' | 'finishing' | 'working'

/** The recorder button's text while a phase is running; the caller supplies `working` and `idle`. */
export const PHASE_LABEL: Partial<Record<TranscribePhase, string>> = {
  connecting: 'Connecting',
  recording: 'Stop',
  finishing: 'Finishing',
}

interface TranscribeHandlers {
  /** Each partial transcript while the learner speaks. */
  onPartial?: (text: string) => void
  /** The final transcript. The caller moves the phase on (to `idle`, or to its own `working`). */
  onFinal: (text: string) => void | Promise<void>
  /** Any failure, including one thrown by `onFinal`; the phase is already `idle`. */
  onError: (err: unknown) => void
}

/**
 * One streaming recording: phase, partial transcript, the countdown and the recorder itself.
 * `start` must be called directly from the tap, because the recorder sets its audio up
 * synchronously up to its first await.
 */
export function useTranscribe({
  anonymous,
  bcp47,
  forSentence,
}: {
  anonymous: boolean
  bcp47?: string
  /** What is said will be translated, which spends one of the day's sentences. */
  forSentence?: boolean
}) {
  const [phase, setPhase] = useState<TranscribePhase>('idle')
  const [partial, setPartial] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS)
  const recorder = useRef<TranscribeRecorder | null>(null)
  const disposed = useRef(false)

  // Leaving the screen mid-recording releases the microphone and drops the result.
  useEffect(() => {
    disposed.current = false
    return () => {
      disposed.current = true
      void recorder.current?.stop()
      recorder.current = null
    }
  }, [])

  // A screen with a record button fetches the capture worklet now, so a tap does not wait for it.
  useEffect(warmRecorder, [])

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [phase])

  const start = (handlers: TranscribeHandlers) => {
    setPartial('')
    setPhase('connecting')
    TranscribeRecorder.start({
      fetchUrl: () => getTranscribeUrl({ anonymous, language: bcp47, forSentence }),
      onPartial: (text) => {
        setPartial(text)
        handlers.onPartial?.(text)
      },
      maxSeconds: MAX_RECORD_SECONDS,
      onAutoStop: () => setPhase('finishing'),
    })
      // Capture is already running here; the socket may still be connecting, and its failure rejects `done`.
      .then((rec) => {
        if (disposed.current) {
          void rec.stop()
          return ''
        }
        recorder.current = rec
        setSecondsLeft(MAX_RECORD_SECONDS)
        setPhase('recording')
        return rec.done
      })
      .then(async (finalText) => {
        recorder.current = null
        if (disposed.current) return
        await handlers.onFinal(finalText)
      })
      .catch((err: unknown) => {
        recorder.current = null
        if (disposed.current) return
        setPhase('idle')
        handlers.onError(err)
      })
  }

  const stop = () => {
    setPhase('finishing')
    void recorder.current?.stop()
  }

  return { phase, setPhase, partial, secondsLeft, start, stop }
}
