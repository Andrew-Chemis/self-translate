import { useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { GlossEntry, Timings, Translation } from '../../shared/types.ts'
import type { BuildPhase } from '../lib/buildup.ts'
import { MachineNote } from './MachineNote.tsx'

type Tab = 'natural' | 'literal' | 'gloss'
export type PlayMode = 'normal' | 'slow'

export interface BuildState {
  step: number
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
  playing: PlayMode | null
  /** Index of the gloss entry sounding now, or -1. */
  activeWord: number
  build: BuildState | null
  audioError: string
  /** The audio could not be made; the card offers a retry instead of the play buttons. */
  audioFailed?: { busy: boolean; onRetry: () => void }
  onPlay: (mode: PlayMode) => void
  onPlayWord: (index: number) => void
  onPlayChunk: (index: number) => void
  onBuildUp: () => void
  onStopBuild: () => void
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

export function ResultCard(props: ResultCardProps) {
  const { english, targetLang, translation, timings, playing, activeWord, build, audioError } =
    props
  const { audioFailed, onPlay, onPlayWord, onPlayChunk, onBuildUp, onStopBuild, footer } = props
  const [tab, setTab] = useState<Tab>('natural')
  const lang = LANGUAGES[targetLang]
  const tabs: Array<[Tab, string]> = [
    ['natural', 'Natural'],
    ['literal', 'Literal'],
    ['gloss', 'Word by word'],
  ]
  const chunks = groupChunks(translation.gloss)
  const timed = timings !== null && !audioFailed
  const joiner = lang.hasReadings ? '' : ' '
  const activeChunk = activeWord >= 0 ? (translation.gloss[activeWord]?.chunk ?? -1) : -1

  return (
    <section className="card result" aria-label="Translation result">
      <p className="muted small">You said</p>
      <p className="english" lang="en">
        {english}
      </p>

      <div className="tabs" role="tablist" aria-label="Translation views">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            className={tab === id ? 'tab active' : 'tab'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="panel">
        {tab === 'natural' && (
          <p className="target" lang={lang.bcp47}>
            {translation.natural}
          </p>
        )}
        {tab === 'literal' && (
          <>
            <p className="target" lang={lang.bcp47}>
              {translation.natural}
            </p>
            <p className="literal" lang="en">
              {translation.literal}
            </p>
          </>
        )}
        {tab === 'gloss' && (
          <ul className="gloss">
            {translation.gloss.map((g, i) => (
              <li key={`${g.word}-${i}`} className={i === activeWord ? 'now' : undefined}>
                {timed ? (
                  <button
                    className="gloss-word word-btn"
                    lang={lang.bcp47}
                    aria-label={`Hear ${g.word}`}
                    onClick={() => onPlayWord(i)}
                  >
                    {g.word}
                  </button>
                ) : (
                  <span className="gloss-word" lang={lang.bcp47}>
                    {g.word}
                  </span>
                )}
                {lang.hasReadings && (g.reading || g.romaji) && (
                  <span className="gloss-reading">
                    {[g.reading, g.romaji].filter(Boolean).join(' / ')}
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
        <div className="row">
          <button
            className="btn primary"
            onClick={() => onPlay('normal')}
            aria-pressed={playing === 'normal'}
          >
            {playing === 'normal' ? 'Playing' : 'Play'}
          </button>
          <button className="btn" onClick={() => onPlay('slow')} aria-pressed={playing === 'slow'}>
            {playing === 'slow' ? 'Playing slowly' : 'Slow'}
          </button>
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
              return (
                <li key={c.index} className={classes}>
                  <button className="chunk-btn" onClick={() => onPlayChunk(c.index)}>
                    <span className="chunk-target" lang={lang.bcp47}>
                      {c.entries.map((e) => e.entry.word).join(joiner)}
                    </span>
                    <span className="chunk-literal" lang="en">
                      {c.entries.map((e) => e.entry.meaning).join(' ')}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          <p className="muted small" role="status" aria-live="polite">
            {build?.phase === 'listen' && 'Listen.'}
            {build?.phase === 'repeat' && 'Your turn: say it out loud.'}
          </p>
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
