import type { MatchedWord } from '../../shared/match.ts'
import { CheckIcon, CrossIcon } from './Icons.tsx'

/**
 * The target words, each marked as recognised or missed. With `showMisses` off every word looks
 * the same, so a correct answer never shows a red word.
 */
export function WordMarks({
  words,
  lang,
  showMisses,
  compare = false,
}: {
  words: ReadonlyArray<MatchedWord>
  lang: string
  showMisses: boolean
  /** Two sentences side by side: a word in only one of them has a dashed line and no icon. */
  compare?: boolean
}) {
  return (
    <p className="heard-words" lang={lang}>
      {words.map((w, i) => {
        const miss = showMisses && w.matched === false
        let cls: string | undefined
        if (w.matched === true) cls = 'word-hit'
        else if (miss) cls = compare ? 'word-missing' : 'word-miss'
        return (
          <span key={i} className={cls}>
            {w.matched === true && (
              <span className="mark-icon">
                <CheckIcon />
              </span>
            )}
            {miss && !compare && (
              <span className="mark-icon">
                <CrossIcon />
              </span>
            )}
            {w.text}
            {miss && <span className="sr-only">{compare ? ' (missing)' : ' (missed)'}</span>}
            {w.matched === true && <span className="sr-only"> (matched)</span>}{' '}
          </span>
        )
      })}
    </p>
  )
}
