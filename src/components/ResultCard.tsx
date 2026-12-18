import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { GlossEntry, Timings, Translation } from '../../shared/types.ts'
import type { BuildPhase } from '../lib/buildup.ts'
import { arrowTarget } from '../lib/keys.ts'
import { usePlayback, type Playback } from '../lib/playback.ts'
import {
  chunkForms,
  buildSentence,
  displayWord,
  otherForms,
  scriptLang,
  sentenceParts,
  type Script,
} from '../lib/script.ts'
import type { SpeedMode } from '../lib/speed.ts'
import { Notice } from './Notice.tsx'
import { MachineNote } from './MachineNote.tsx'
import { Segmented } from './Segmented.tsx'
import { StatusLine } from './StatusLine.tsx'

type Tab = 'natural' | 'literal' | 'gloss'

export interface BuildState {
  step: number
  total: number
  phase: BuildPhase
  /** The chunk being added in this step, and the last chunk. */
  from: number
  to: number
}

export interface ResultCardProps {
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  speed: SpeedMode
  script: Script
  /** Playing flag and the sounding word; subscribed to by the parts that show them. */
  playback: Playback
  build: BuildState | null
  /** Build up ran to the end and nothing has replaced that yet. */
  buildDone: boolean
  /** Build up waits for a tap instead of the timer. */
  manualBuild: boolean
  audioError: string
  /** The audio could not be made; the card offers a retry instead of the play buttons. */
  audioFailed?: { busy: boolean; onRetry: () => void; error?: string } | undefined
  /** Focus the sentence when the card appears. */
  focusOnMount?: boolean | undefined
  onSpeed: (mode: SpeedMode) => void
  onPlayWord: (index: number) => void
  onPlayChunk: (index: number) => void
  onBuildUp: () => void
  onStopBuild: () => void
  onManualBuild: (manual: boolean) => void
  onRepeatStep: () => void
  onNextStep: () => void
  footer?: React.ReactNode
  /** Shown under the chunks; in two columns it sits in the right-hand one. */
  aside?: React.ReactNode
}

interface ChunkView {
  index: number
  entries: Array<{ entry: GlossEntry; at: number }>
}

function groupChunks(gloss: ReadonlyArray<GlossEntry>): ChunkView[] {
  const chunks: ChunkView[] = []
  gloss.forEach((entry, at) => {
    const last = chunks[chunks.length - 1]
    if (last && last.entries[0]?.entry.chunk === entry.chunk) last.entries.push({ entry, at })
    else chunks.push({ index: chunks.length, entries: [{ entry, at }] })
  })
  return chunks
}

const TABS: Array<[Tab, string]> = [
  ['natural', 'Natural'],
  ['literal', 'Literal'],
  ['gloss', 'Words'],
]

export function ResultCard(props: ResultCardProps) {
  const { targetLang, translation, timings, speed, script, playback } = props
  const { build, buildDone, manualBuild, audioError, audioFailed, focusOnMount, footer, aside } =
    props
  const { onSpeed, onPlayWord, onPlayChunk, onBuildUp, onStopBuild } = props
  const { onManualBuild, onRepeatStep, onNextStep } = props
  const [tab, setTab] = useState<Tab>('natural')
  const sentence = useRef<HTMLDivElement | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const lang = LANGUAGES[targetLang]
  const chunks = groupChunks(translation.gloss)
  const timed = timings !== null && !audioFailed
  const tagFor = (s: Script) => (lang.hasReadings ? scriptLang(s, lang.bcp47) : lang.bcp47)
  const shownScript: Script = lang.hasReadings ? script : 'kanji'

  useEffect(() => {
    if (focusOnMount) sentence.current?.focus({ preventScroll: true })
  }, [focusOnMount])

  const sentenceView = (
    <SentenceView
      playback={playback}
      translation={translation}
      script={shownScript}
      timed={timed}
      onPlayWord={onPlayWord}
    />
  )

  return (
    // A named group of the tabs and controls; a fieldset would add its own border and min-width.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="result" aria-label="Translation result" role="group">
      <div className="result-main">
        <div className="tabs" role="tablist" aria-label="Translation views">
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className={tab === id ? 'tab active' : 'tab'}
              onClick={() => setTab(id)}
              onKeyDown={(e) => {
                const to = arrowTarget(e.key, i, TABS.length)
                if (to === null) return
                e.preventDefault()
                tabRefs.current[to]?.focus()
                setTab((TABS[to] as [Tab, string])[0])
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="panel">
          {(tab === 'natural' || tab === 'literal') && (
            <div
              className="sentence target"
              ref={sentence}
              tabIndex={-1}
              lang={tagFor(shownScript)}
            >
              {sentenceView}
            </div>
          )}
          {tab === 'literal' && (
            <p className="literal" lang="en">
              {translation.literal}
            </p>
          )}
          {tab === 'gloss' && (
            <GlossList
              playback={playback}
              translation={translation}
              script={shownScript}
              lang={lang}
              tag={tagFor(shownScript)}
              timed={timed}
              onPlayWord={onPlayWord}
            />
          )}
        </div>
        <MachineNote />

        {audioFailed ? (
          <div className="row">
            <Notice>The audio could not be made. The translation above is still good.</Notice>
            <button
              className="btn primary"
              disabled={audioFailed.busy}
              onClick={audioFailed.onRetry}
            >
              {audioFailed.busy ? 'Retrying' : 'Retry audio'}
            </button>
            {audioFailed.error && <Notice kind="error">{audioFailed.error}</Notice>}
          </div>
        ) : (
          <div className="row playbar">
            <SpeedPicker playback={playback} speed={speed} onSpeed={onSpeed} />
            {timed && (
              <button
                className={build ? 'btn danger buildbtn' : 'btn buildbtn'}
                onClick={build ? onStopBuild : onBuildUp}
              >
                {build ? 'Stop' : 'Build up'}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="result-side">
        {timed && chunks.length > 0 && (
          <div className="buildup">
            <p className="muted small" id="chunks-label">
              Word order, phrase by phrase. Tap a phrase to hear it.
              {timings.estimated ? ' Timings are approximate for this phrase.' : ''}
            </p>
            <ChunkList
              playback={playback}
              translation={translation}
              chunks={chunks}
              build={build}
              script={shownScript}
              lang={lang}
              tag={tagFor(shownScript)}
              onPlayChunk={onPlayChunk}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={manualBuild}
                onChange={(e) => onManualBuild(e.target.checked)}
              />
              Wait for my tap before the next step
            </label>
            <StatusLine>{buildStatus(build, buildDone)}</StatusLine>
            <div className="row buildsteps">
              <button className="btn" disabled={build?.phase !== 'repeat'} onClick={onRepeatStep}>
                Repeat step
              </button>
              <button
                className="btn primary"
                disabled={build?.phase !== 'repeat'}
                onClick={onNextStep}
              >
                {build && build.step + 1 >= build.total ? 'Finish' : 'Next step'}
              </button>
            </div>
          </div>
        )}
        {audioError && (
          <p role="alert" className="error">
            {audioError}
          </p>
        )}
        {footer}
        {aside}
      </div>
    </div>
  )
}

function buildStatus(build: BuildState | null, buildDone: boolean): string {
  if (build) {
    return `Step ${build.step + 1} of ${build.total} · ${build.phase === 'listen' ? 'Listen' : 'Your turn'}`
  }
  return buildDone ? 'Finished. Now say the whole sentence.' : ''
}

function SentenceView({
  playback,
  translation,
  script,
  timed,
  onPlayWord,
}: {
  playback: Playback
  translation: Translation
  script: Script
  timed: boolean
  onPlayWord: (index: number) => void
}) {
  const activeWord = usePlayback(playback, (p) => p.activeWord)
  if (!timed && script === 'kanji') {
    return <span>{buildSentence(translation.natural, translation.gloss, 'kanji')}</span>
  }
  const parts = sentenceParts(translation.natural, translation.gloss, script)
  return parts.map((p, i) =>
    p.word !== null && timed ? (
      <button
        key={i}
        className={p.word === activeWord ? 'sentence-word word-btn now' : 'sentence-word word-btn'}
        aria-label={`${p.text}, ${translation.gloss[p.word]?.meaning ?? ''}. Hear it`}
        onClick={() => onPlayWord(p.word as number)}
      >
        {p.text}
      </button>
    ) : (
      <span key={i}>{p.text}</span>
    ),
  )
}

function GlossList({
  playback,
  translation,
  script,
  lang,
  tag,
  timed,
  onPlayWord,
}: {
  playback: Playback
  translation: Translation
  script: Script
  lang: (typeof LANGUAGES)[LangCode]
  tag: string
  timed: boolean
  onPlayWord: (index: number) => void
}) {
  const activeWord = usePlayback(playback, (p) => p.activeWord)
  return (
    <ul className="gloss">
      {translation.gloss.map((g, i) => (
        <li key={`${g.word}-${i}`} className={i === activeWord ? 'now' : undefined}>
          {timed ? (
            <button
              className="gloss-word word-btn"
              lang={tag}
              aria-label={`${displayWord(g, script)}. Hear it`}
              onClick={() => onPlayWord(i)}
            >
              {displayWord(g, script)}
            </button>
          ) : (
            <span className="gloss-word" lang={tag}>
              {displayWord(g, script)}
            </span>
          )}
          {lang.hasReadings && (
            <span className="gloss-reading">
              {otherForms(g, script).map((form, k) => (
                <span key={form}>
                  {k > 0 && ' / '}
                  <span lang={form === g.romaji ? 'ja-Latn' : lang.bcp47}>{form}</span>
                </span>
              ))}
            </span>
          )}
          <span className="gloss-meaning">{g.meaning}</span>
        </li>
      ))}
    </ul>
  )
}

function ChunkList({
  playback,
  translation,
  chunks,
  build,
  script,
  lang,
  tag,
  onPlayChunk,
}: {
  playback: Playback
  translation: Translation
  chunks: ChunkView[]
  build: BuildState | null
  script: Script
  lang: (typeof LANGUAGES)[LangCode]
  tag: string
  onPlayChunk: (index: number) => void
}) {
  const activeChunk = usePlayback(playback, (p) =>
    p.activeWord >= 0 ? (translation.gloss[p.activeWord]?.chunk ?? -1) : -1,
  )
  return (
    <ol className="chunks" aria-labelledby="chunks-label">
      {chunks.map((c) => {
        const inStep = build !== null && c.index >= build.from && c.index <= build.to
        const classes = [
          'chunk',
          inStep ? 'in-step' : '',
          build?.from === c.index ? 'added' : '',
          activeChunk === c.index ? 'now' : '',
        ]
          .filter(Boolean)
          .join(' ')
        const forms = chunkForms(
          c.entries.map((e) => e.entry),
          script,
          lang.hasReadings,
        )
        return (
          <li key={c.index} className={classes} aria-current={inStep ? 'step' : undefined}>
            <button className="chunk-btn" onClick={() => onPlayChunk(c.index)}>
              <span className="chunk-target" lang={tag}>
                {forms.headline}
              </span>
              {forms.others.length > 0 && (
                <span className="chunk-other muted small">
                  {forms.others.map((form, k) => (
                    <span key={form}>
                      {k > 0 && ' / '}
                      <span
                        lang={/[\u3040-\u30ff\u4e00-\u9fff]/.test(form) ? lang.bcp47 : 'ja-Latn'}
                      >
                        {form}
                      </span>
                    </span>
                  ))}
                </span>
              )}
              <span className="chunk-literal" lang="en">
                {c.entries.map((e) => e.entry.meaning).join(' ')}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function SpeedPicker({
  playback,
  speed,
  onSpeed,
}: {
  playback: Playback
  speed: SpeedMode
  onSpeed: (mode: SpeedMode) => void
}) {
  const playing = usePlayback(playback, (p) => p.playing)
  return (
    <>
      <Segmented
        label="Speed. Tap to play the sentence."
        value={speed}
        onSelect={onSpeed}
        icon={speedIcon(playing, speed)}
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'slow', label: 'Slow' },
        ]}
      />
      <output className="sr-only" aria-live="polite">
        {playing ? 'Playing' : ''}
      </output>
    </>
  )
}

function PlayGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" focusable="false">
      <path d="M3 1.5v11l9-5.5z" fill="currentColor" />
    </svg>
  )
}

function PlayingBars() {
  return (
    <span className="bars">
      <i />
      <i />
      <i />
    </span>
  )
}

/** The tapped speed segment shows moving bars while the sentence plays; the other keeps a play glyph. */
function speedIcon(playing: boolean, speed: SpeedMode) {
  return (value: SpeedMode) => (playing && value === speed ? <PlayingBars /> : <PlayGlyph />)
}
