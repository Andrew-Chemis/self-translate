import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { GlossEntry, Timings, Translation } from '../../shared/types.ts'
import type { BuildPhase } from '../lib/buildup.ts'
import { arrowTarget } from '../lib/keys.ts'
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
import { MachineNote } from './MachineNote.tsx'
import { Segmented } from './Segmented.tsx'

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
  english: string
  targetLang: LangCode
  translation: Translation
  timings: Timings | null
  speed: SpeedMode
  script: Script
  playing: boolean
  /** Index of the gloss entry sounding now, or -1. */
  activeWord: number
  build: BuildState | null
  /** Build up waits for a tap instead of the timer. */
  manualBuild: boolean
  audioError: string
  /** The audio could not be made; the card offers a retry instead of the play buttons. */
  audioFailed?: { busy: boolean; onRetry: () => void }
  /** Move to the sentence and focus it when the card appears. */
  focusOnMount?: boolean
  onSpeed: (mode: SpeedMode) => void
  onScript: (script: Script) => void
  onPlayWord: (index: number) => void
  onPlayChunk: (index: number) => void
  onBuildUp: () => void
  onStopBuild: () => void
  onManualBuild: (manual: boolean) => void
  onRepeatStep: () => void
  onNextStep: () => void
  footer?: React.ReactNode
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
  ['gloss', 'Word by word'],
]

export function ResultCard(props: ResultCardProps) {
  const { english, targetLang, translation, timings, speed, script, playing, activeWord } = props
  const { build, manualBuild, audioError, audioFailed, focusOnMount, footer } = props
  const { onSpeed, onScript, onPlayWord, onPlayChunk, onBuildUp, onStopBuild } = props
  const { onManualBuild, onRepeatStep, onNextStep } = props
  const [tab, setTab] = useState<Tab>('natural')
  const sentence = useRef<HTMLDivElement | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const lang = LANGUAGES[targetLang]
  const chunks = groupChunks(translation.gloss)
  const timed = timings !== null && !audioFailed
  const activeChunk = activeWord >= 0 ? (translation.gloss[activeWord]?.chunk ?? -1) : -1
  const tagFor = (s: Script) => (lang.hasReadings ? scriptLang(s, lang.bcp47) : lang.bcp47)
  const shownScript: Script = lang.hasReadings ? script : 'kanji'
  const parts = sentenceParts(translation.natural, translation.gloss, shownScript)

  useEffect(() => {
    if (!focusOnMount) return
    const el = sentence.current
    if (!el) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    el.focus({ preventScroll: true })
  }, [focusOnMount])

  const sentenceView =
    timed || shownScript !== 'kanji' ? (
      parts.map((p, i) =>
        p.word !== null && timed ? (
          <button
            key={i}
            className={
              p.word === activeWord ? 'sentence-word word-btn now' : 'sentence-word word-btn'
            }
            aria-label={`Hear ${translation.gloss[p.word]?.meaning || p.text}`}
            onClick={() => onPlayWord(p.word as number)}
          >
            {p.text}
          </button>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )
    ) : (
      <span>{buildSentence(translation.natural, translation.gloss, 'kanji')}</span>
    )

  return (
    <section className="card result" aria-label="Translation result">
      <p className="muted small">You said</p>
      <p className="english" lang="en">
        {english}
      </p>

      {lang.hasReadings && (
        <Segmented
          label="Writing"
          className="script-toggle"
          value={script}
          onSelect={onScript}
          options={[
            { value: 'kanji', label: '漢字', lang: 'ja', name: 'Kanji' },
            { value: 'kana', label: 'かな', lang: 'ja', name: 'Kana' },
            { value: 'romaji', label: 'abc', name: 'Romaji' },
          ]}
        />
      )}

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
          <div className="sentence target" ref={sentence} tabIndex={-1} lang={tagFor(shownScript)}>
            {sentenceView}
          </div>
        )}
        {tab === 'literal' && (
          <p className="literal" lang="en">
            {translation.literal}
          </p>
        )}
        {tab === 'gloss' && (
          <ul className="gloss">
            {translation.gloss.map((g, i) => (
              <li key={`${g.word}-${i}`} className={i === activeWord ? 'now' : undefined}>
                {timed ? (
                  <button
                    className="gloss-word word-btn"
                    lang={tagFor(shownScript)}
                    aria-label={`Hear ${g.word}`}
                    onClick={() => onPlayWord(i)}
                  >
                    {displayWord(g, shownScript)}
                  </button>
                ) : (
                  <span className="gloss-word" lang={tagFor(shownScript)}>
                    {displayWord(g, shownScript)}
                  </span>
                )}
                {lang.hasReadings && (
                  <span className="gloss-reading">
                    {otherForms(g, shownScript).map((form, k) => (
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
        )}
      </div>
      <MachineNote />

      {audioFailed ? (
        <div className="row">
          <p role="status" className="notice">
            The audio could not be made. The translation above is still good.
          </p>
          <button className="btn primary" disabled={audioFailed.busy} onClick={audioFailed.onRetry}>
            {audioFailed.busy ? 'Retrying' : 'Retry audio'}
          </button>
        </div>
      ) : (
        <div className="row playbar">
          <Segmented
            label="Speed. Tap to play the sentence."
            value={speed}
            onSelect={onSpeed}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'slow', label: 'Slow' },
            ]}
          />
          <span className="muted small" role="status">
            {playing ? 'Playing' : ''}
          </span>
          {timed &&
            (build ? (
              <button className="btn danger" onClick={onStopBuild}>
                Stop
              </button>
            ) : (
              <button className="btn" onClick={onBuildUp}>
                Build up
              </button>
            ))}
        </div>
      )}

      {timed && chunks.length > 0 && (
        <div className="buildup">
          <p className="muted small" id="chunks-label">
            Word order, phrase by phrase. Tap a phrase to hear it.
            {timings.estimated ? ' Timings are approximate for this phrase.' : ''}
          </p>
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
                shownScript,
                lang.hasReadings,
              )
              return (
                <li key={c.index} className={classes}>
                  <button className="chunk-btn" onClick={() => onPlayChunk(c.index)}>
                    <span className="chunk-target" lang={tagFor(shownScript)}>
                      {forms.headline}
                    </span>
                    {forms.others.length > 0 && (
                      <span className="chunk-other muted small">{forms.others.join(' / ')}</span>
                    )}
                    <span className="chunk-literal" lang="en">
                      {c.entries.map((e) => e.entry.meaning).join(' ')}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          <label className="check">
            <input
              type="checkbox"
              checked={manualBuild}
              onChange={(e) => onManualBuild(e.target.checked)}
            />
            Wait for my tap before the next step
          </label>
          <p className="muted small" role="status" aria-live="polite">
            {build && `Step ${build.step + 1} of ${build.total}. `}
            {build?.phase === 'listen' && 'Listen.'}
            {build?.phase === 'repeat' && 'Your turn: say it out loud.'}
          </p>
          {build?.phase === 'repeat' && (
            <div className="row">
              <button className="btn" onClick={onRepeatStep}>
                Repeat step
              </button>
              <button className="btn primary" onClick={onNextStep}>
                {build.step + 1 >= build.total ? 'Finish' : 'Next step'}
              </button>
            </div>
          )}
        </div>
      )}
      {audioError && (
        <p role="alert" className="error">
          {audioError}
        </p>
      )}
      {footer}
    </section>
  )
}
