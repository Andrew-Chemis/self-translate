import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { GlossEntry, Timings, Translation } from '../../shared/types.ts'
import { buildStatus, type BuildState } from '../lib/buildup.ts'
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
import { Ruby } from './Ruby.tsx'
import { PlayGlyph, PlayingBars } from './Icons.tsx'
import { MachineNote } from './MachineNote.tsx'
import { Segmented } from './Segmented.tsx'
import { StatusLine } from './StatusLine.tsx'

type Tab = 'natural' | 'literal' | 'gloss'

/** The audio could not be made; the card offers a retry instead of the play buttons. */
export interface AudioFailure {
  busy: boolean
  onRetry: () => void
  error?: string | undefined
}

/** Build up state and the controls that drive it. */
interface BuildControls {
  /** The running step, or null when idle. */
  state: BuildState | null
  /** Build up ran to the end and nothing has replaced that yet. */
  done: boolean
  /** Build up waits for a tap instead of the timer. */
  manual: boolean
  onStart: () => void
  onStop: () => void
  onManual: (manual: boolean) => void
  onRepeatStep: () => void
  onNextStep: () => void
}

interface ResultCardProps {
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  speed: SpeedMode
  script: Script
  /** Playing flag and the sounding word; subscribed to by the parts that show them. */
  playback: Playback
  build: BuildControls
  audioError: string
  audioFailed?: AudioFailure | undefined
  /** Focus the sentence when the card appears. */
  focusOnMount?: boolean | undefined
  onSpeed: (mode: SpeedMode) => void
  onPlayWord: (index: number) => void
  onPlayChunk: (index: number) => void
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

export function ResultCard(props: ResultCardProps) {
  const { targetLang, translation, timings, speed, script, playback, build } = props
  const { audioError, audioFailed, focusOnMount, footer, aside } = props
  const { onSpeed, onPlayWord, onPlayChunk } = props
  const sentence = useRef<HTMLDivElement | null>(null)
  const lang = LANGUAGES[targetLang]
  const chunks = groupChunks(translation.gloss)
  const timed = timings !== null && !audioFailed
  const tagFor = (s: Script) => (lang.hasReadings ? scriptLang(s, lang.bcp47) : lang.bcp47)
  const shownScript: Script = lang.hasReadings ? script : 'kanji'
  // The step controls have nothing to act on until Build up has been tapped; their room stays.
  const buildStarted = build.state !== null || build.done

  useEffect(() => {
    if (focusOnMount) sentence.current?.focus({ preventScroll: true })
  }, [focusOnMount])

  return (
    // A named group of the tabs and controls; a fieldset would add its own border and min-width.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="result" aria-label="Translation result" role="group">
      <div className="result-main">
        <ResultTabs
          playback={playback}
          translation={translation}
          script={shownScript}
          lang={lang}
          tag={tagFor(shownScript)}
          timed={timed}
          sentenceRef={sentence}
          onPlayWord={onPlayWord}
        >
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
                  className={build.state ? 'btn danger buildbtn' : 'btn buildbtn'}
                  onClick={build.state ? build.onStop : build.onStart}
                >
                  {build.state ? 'Stop' : 'Build up'}
                </button>
              )}
            </div>
          )}
        </ResultTabs>
      </div>
      <div className="result-side">
        {timed && chunks.length > 0 && (
          <div className="buildup">
            <p className="muted small" id="chunks-label">
              Word order, one piece at a time. Tap a word to hear it.
              {timings.estimated ? ' Timings are approximate for this phrase.' : ''}
            </p>
            <ChunkList
              playback={playback}
              translation={translation}
              chunks={chunks}
              build={build.state}
              script={shownScript}
              lang={lang}
              tag={tagFor(shownScript)}
              onPlayChunk={onPlayChunk}
            />
            <label className={buildStarted ? 'check' : 'check dormant'}>
              <input
                type="checkbox"
                checked={build.manual}
                onChange={(e) => build.onManual(e.target.checked)}
              />
              Wait for my tap before the next step
            </label>
            <StatusLine>{buildStatus(build.state, build.done)}</StatusLine>
            <div className={buildStarted ? 'row buildsteps' : 'row buildsteps dormant'}>
              <button
                className="btn"
                disabled={build.state?.phase !== 'repeat'}
                onClick={build.onRepeatStep}
              >
                Repeat step
              </button>
              <button
                className="btn primary"
                disabled={build.state?.phase !== 'repeat'}
                onClick={build.onNextStep}
              >
                {build.state && build.state.step + 1 >= build.state.total ? 'Finish' : 'Next step'}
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

const TABS: Array<[Tab, string]> = [
  ['natural', 'Natural'],
  ['literal', 'Literal'],
  ['gloss', 'Words'],
]

type LanguageConfig = (typeof LANGUAGES)[LangCode]

function ResultTabs({
  playback,
  translation,
  script,
  lang,
  tag,
  timed,
  sentenceRef,
  onPlayWord,
  children,
}: {
  playback: Playback
  translation: Translation
  script: Script
  lang: LanguageConfig
  tag: string
  timed: boolean
  sentenceRef: React.RefObject<HTMLDivElement | null>
  onPlayWord: (index: number) => void
  /** The machine note and the play bar, which share the stage with the sentence. */
  children: React.ReactNode
}) {
  const [tab, setTab] = useState<Tab>('natural')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  return (
    <>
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

      <div className="stage">
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="panel">
          {(tab === 'natural' || tab === 'literal') && (
            <div className="sentence target" ref={sentenceRef} tabIndex={-1} lang={tag}>
              <SentenceView
                playback={playback}
                translation={translation}
                script={script}
                ruby={lang.hasReadings && script === 'kanji'}
                timed={timed}
                onPlayWord={onPlayWord}
              />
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
              script={script}
              lang={lang}
              tag={tag}
              timed={timed}
              onPlayWord={onPlayWord}
            />
          )}
        </div>
        {children}
      </div>
    </>
  )
}

/** Alternate forms of a word or chunk; a kana or kanji form is tagged as the language, the rest as romaji. */
function OtherForms({ forms, bcp47 }: { forms: string[]; bcp47: string }) {
  return forms.map((form, k) => (
    <span key={form}>
      {k > 0 && ' / '}
      <span lang={/[\u3040-\u30ff\u4e00-\u9fff]/.test(form) ? bcp47 : 'ja-Latn'}>{form}</span>
    </span>
  ))
}

function SentenceView({
  playback,
  translation,
  script,
  ruby,
  timed,
  onPlayWord,
}: {
  playback: Playback
  translation: Translation
  script: Script
  /** Show each word's reading over its kanji. */
  ruby: boolean
  timed: boolean
  onPlayWord: (index: number) => void
}) {
  const activeWord = usePlayback(playback, (p) => p.activeWord)
  if (!timed && script === 'kanji' && !ruby) {
    return <span>{buildSentence(translation.natural, translation.gloss, 'kanji')}</span>
  }
  const parts = sentenceParts(translation.natural, translation.gloss, script)
  const body = (text: string, word: number | null) =>
    ruby && word !== null ? (
      <Ruby text={text} reading={translation.gloss[word]?.reading ?? ''} />
    ) : (
      text
    )
  return parts.map((p, i) =>
    p.word !== null && timed ? (
      <button
        key={i}
        className={p.word === activeWord ? 'sentence-word word-btn now' : 'sentence-word word-btn'}
        // A label that drops the reading would not match the visible ruby text (WCAG 2.5.3).
        aria-label={
          ruby ? undefined : `${p.text}, ${translation.gloss[p.word]?.meaning ?? ''}. Hear it`
        }
        onClick={() => onPlayWord(p.word as number)}
      >
        {body(p.text, p.word)}
        {ruby && (
          <span className="sr-only">, {translation.gloss[p.word]?.meaning ?? ''}. Hear it</span>
        )}
      </button>
    ) : (
      <span key={i}>{body(p.text, p.word)}</span>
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
  lang: LanguageConfig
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
              <OtherForms forms={otherForms(g, script)} bcp47={lang.bcp47} />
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
  lang: LanguageConfig
  tag: string
  onPlayChunk: (index: number) => void
}) {
  const activeChunk = usePlayback(playback, (p) =>
    p.activeWord >= 0 ? (translation.gloss[p.activeWord]?.chunk ?? -1) : -1,
  )
  // Each step brings the piece it adds into view, clear of the record bar.
  const list = useRef<HTMLOListElement | null>(null)
  const from = build?.from
  useEffect(() => {
    if (from === undefined) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    list.current?.children[from]?.scrollIntoView?.({
      block: 'nearest',
      behavior: calm ? 'auto' : 'smooth',
    })
  }, [from])
  return (
    <ol className="chunks" ref={list} aria-labelledby="chunks-label">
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
              {forms.others.map((form) => (
                <span key={form} className="chunk-other muted small">
                  <OtherForms forms={[form]} bcp47={lang.bcp47} />
                </span>
              ))}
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

/** The tapped speed segment shows moving bars while the sentence plays; the other keeps a play glyph. */
function speedIcon(playing: boolean, speed: SpeedMode) {
  return (value: SpeedMode) => (playing && value === speed ? <PlayingBars /> : <PlayGlyph />)
}
