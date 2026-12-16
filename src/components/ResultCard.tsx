import { useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { Translation } from '../../shared/types.ts'
import { MachineNote } from './MachineNote.tsx'

type Tab = 'natural' | 'literal' | 'gloss'
export type PlayMode = 'normal' | 'slow'

export interface ResultCardProps {
  english: string
  targetLang: LangCode
  translation: Translation
  playing: PlayMode | null
  audioError: string
  onPlay: (mode: PlayMode) => void
  footer?: React.ReactNode
}

export function ResultCard(props: ResultCardProps) {
  const { english, targetLang, translation, playing, audioError, onPlay, footer } = props
  const [tab, setTab] = useState<Tab>('natural')
  const lang = LANGUAGES[targetLang]
  const tabs: Array<[Tab, string]> = [
    ['natural', 'Natural'],
    ['literal', 'Literal'],
    ['gloss', 'Word by word'],
  ]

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
              <li key={`${g.word}-${i}`}>
                <span className="gloss-word" lang={lang.bcp47}>
                  {g.word}
                </span>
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
      </div>
      {audioError && (
        <p role="alert" className="error">
          {audioError}
        </p>
      )}
      {footer}
    </section>
  )
}
