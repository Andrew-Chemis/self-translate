import { useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import {
  glossIndexOf,
  notHeardWords,
  trailingMissFrom,
  type MatchedWord,
  type MatchTarget,
} from '../../shared/match.ts'
import { partsOfPhrase, soundPart, type Part } from '../../shared/parts.ts'
import { firstMiss, missedSounds, type MissedSound } from '../../shared/sounds.ts'
import type { Timings } from '../../shared/types.ts'
import { audioErrorMessage, type PhraseAudio } from '../lib/audio.ts'
import { useOpenToday } from '../lib/nav.tsx'
import { usePrefs } from '../lib/prefs.tsx'
import { chunkForms, wordLabel } from '../../shared/script.ts'
import { playInMode } from '../lib/speed.ts'
import { useBrowserBack } from '../lib/useBrowserBack.ts'
import type { LearnTracking } from '../lib/useLearnTracking.ts'
import { Notice } from './Notice.tsx'
import { SoundDrill } from './SoundDrill.tsx'

type Drill = { kind: 'sound'; miss: MissedSound } | { kind: 'word'; wordIndex: number }

function drillWord(drill: Drill | null): number {
  if (!drill) return -1
  return drill.kind === 'sound' ? drill.miss.wordIndex : drill.wordIndex
}

/** Says where the misses went, only when the try was saved. The paragraph is always mounted. */
function TodayNote({ show }: { show: boolean }) {
  const openToday = useOpenToday()
  return (
    <p className="muted small today-note">
      {show && (
        <>
          It is in{' '}
          {openToday ? (
            <button className="link" onClick={openToday}>
              Today&apos;s session
            </button>
          ) : (
            "Today's session"
          )}
          .
        </>
      )}
    </p>
  )
}

/** What the check missed, or that nothing was. */
function Headline({
  words,
  verb,
  accepted,
  bcp47,
}: {
  words: readonly string[]
  verb: string
  accepted: boolean
  bcp47: string
}) {
  if (words.length === 0) return <p className="not-heard">{`Every word was ${verb}.`}</p>
  if (accepted) return <p className="not-heard">Right, said another way.</p>
  return (
    <p className="not-heard">
      Not {verb}: <strong lang={bcp47}>{words.join(', ')}</strong>
    </p>
  )
}

/** The words and sounds a check did not hear, and the one action that follows: a build up or a drill. */
export function NotHeard({
  lang,
  target,
  timings,
  anonymous,
  words,
  misses,
  getTarget,
  tracking,
  tracked,
  onBuildFrom,
  verb = 'heard',
  accepted = false,
  children,
}: {
  lang: LangCode
  target: MatchTarget
  timings?: Timings | null | undefined
  anonymous: boolean
  words: readonly MatchedWord[]
  /** Sound-level misses of a spoken attempt; empty for typed text. */
  misses: readonly MissedSound[]
  getTarget: () => PhraseAudio
  tracking: LearnTracking
  /** The try was saved, so its misses are in Today's session. */
  tracked: boolean
  /** Starts Build up at a chunk; when absent a trailing miss gets the drill instead. */
  onBuildFrom?: ((chunk: number) => void) | undefined
  /** How the words arrived: spoken, typed or tapped. */
  verb?: 'heard' | 'typed' | 'placed'
  /** The meaning was right, so words the answer did without are not misses. */
  accepted?: boolean
  /** Goes directly under the words not heard. */
  children?: React.ReactNode
}) {
  const l = LANGUAGES[lang]
  const { script } = usePrefs()
  const [drill, setDrill] = useState<Drill | null>(null)
  const [error, setError] = useState('')
  const endDrill = () => setDrill(null)
  useBrowserBack(endDrill, drill !== null)

  const named = words.flatMap((w, i) => {
    if (w.matched !== false) return []
    const entry = target.gloss[glossIndexOf(words, i, target.gloss)]
    return [entry ? wordLabel(entry, script, l.hasReadings) : w.text]
  })
  const notHeard = notHeardWords(words)
  const firstWord = glossIndexOf(
    words,
    words.findIndex((w) => w.matched === false),
    target.gloss,
  )
  const chunk =
    target.gloss[glossIndexOf(words, trailingMissFrom(words), target.gloss)]?.chunk ?? -1
  const canBuild = chunk >= 0 && Boolean(onBuildFrom) && (timings?.chunks.length ?? 0) > chunk

  let action: { label: string; run: () => void } | null = null
  if (accepted) {
    // Nothing to practise: the answer was right.
  } else if (canBuild && onBuildFrom) {
    const entries = target.gloss.filter((g) => g.chunk === chunk)
    action = {
      label: `Build up from ${chunkForms(entries, script, l.hasReadings).headline}`,
      run: () => onBuildFrom(chunk),
    }
  } else {
    const sound = firstMiss(misses)
    if (sound) {
      action = {
        label: 'Drill the first missed sound',
        run: () => setDrill({ kind: 'sound', miss: sound }),
      }
    } else if (firstWord >= 0) {
      action = {
        label: 'Drill the first missed word',
        run: () => setDrill({ kind: 'word', wordIndex: firstWord }),
      }
    }
  }

  const playWord = (wordIndex: number, speed: 'slow' | 'normal') => {
    const player = getTarget()
    player.unlock()
    const span = timings?.words[wordIndex]
    setError('')
    playInMode(player, speed, span ? { span, kind: 'words' } : null).catch((err: unknown) =>
      setError(audioErrorMessage(err)),
    )
  }

  const wordIndex = drillWord(drill)
  const entry = target.gloss[wordIndex]
  const wordPart: Part | undefined =
    drill?.kind === 'word'
      ? partsOfPhrase(lang, target).find((p) => p.kind === 'word' && p.wordIndex === wordIndex)
      : undefined

  return (
    <>
      <Headline words={named} verb={verb} accepted={accepted} bcp47={l.bcp47} />
      {children}
      <TodayNote show={notHeard.length > 0 && tracked && !accepted} />
      {action && (
        <button className="btn primary" disabled={drill !== null} onClick={action.run}>
          {action.label}
        </button>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {drill && entry && (
        <SoundDrill
          key={`${drill.kind}:${wordIndex}`}
          lang={lang}
          entry={entry}
          kind={drill.kind}
          unit={drill.kind === 'sound' ? drill.miss.unit : entry.word}
          isHeard={
            drill.kind === 'word'
              ? (text) =>
                  missedSounds(lang, { natural: entry.word, gloss: [entry] }, text).length === 0
              : undefined
          }
          anonymous={anonymous}
          onPlayWord={(speed) => playWord(wordIndex, speed)}
          onResult={(heard, _n, last) => {
            if (!last) return
            const part =
              wordPart ?? (drill.kind === 'sound' ? soundPart(lang, drill.miss.unit) : null)
            if (part) void tracking.trackDrill(part, heard)
          }}
          onBack={endDrill}
        />
      )}
    </>
  )
}
