import { useEffect, useRef } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { Script } from '../lib/script.ts'
import { BackChevron } from './BackChevron.tsx'
import { Segmented } from './Segmented.tsx'

export type PhraseMode = 'learn' | 'say'

/**
 * One phrase, one card: a back row when the card has somewhere to go back to, then one row (a
 * Learn | Say it switch, and the writing switch where the language has readings), the English
 * sentence, then the body. The row keeps its height in every mode and language, so switching
 * never moves the sentence under it.
 */
export function PhraseCard({
  english,
  targetLang,
  mode,
  onMode,
  script,
  onScript,
  scrollOnMount,
  onBack,
  children,
}: {
  english: string
  targetLang: LangCode
  mode: PhraseMode
  onMode: (mode: PhraseMode) => void
  script: Script
  onScript: (script: Script) => void
  /** Bring the top of the card into view when it appears. */
  scrollOnMount?: boolean | undefined
  /** Where the back chevron goes; without it the card has no back control. */
  onBack?: (() => void) | undefined
  children: React.ReactNode
}) {
  const card = useRef<HTMLElement | null>(null)
  const lang = LANGUAGES[targetLang]

  useEffect(() => {
    if (!scrollOnMount) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    card.current?.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }, [scrollOnMount])

  return (
    <section className="card phrase" aria-label="Phrase" ref={card}>
      {onBack && (
        <div className="back-row">
          <BackChevron onBack={onBack} />
        </div>
      )}
      <div className="mode-row">
        <div className="mode-left">
          <Segmented
            label="Mode"
            className="compact"
            value={mode}
            onSelect={onMode}
            options={[
              { value: 'learn', label: 'Learn' },
              { value: 'say', label: 'Say it', name: `Say it in ${lang.label}` },
            ]}
          />
        </div>
        {mode === 'learn' && lang.hasReadings && (
          <Segmented
            label="Writing"
            className="compact"
            value={script}
            onSelect={onScript}
            options={[
              { value: 'kanji', label: '漢字', lang: 'ja', name: 'Kanji' },
              { value: 'kana', label: 'かな', lang: 'ja', name: 'Kana' },
              { value: 'romaji', label: 'abc', name: 'Romaji' },
            ]}
          />
        )}
      </div>
      <p className="phrase-english" lang="en">
        {english}
      </p>
      {children}
    </section>
  )
}
