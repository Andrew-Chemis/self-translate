import { rubyPairs } from '../../shared/furigana.ts'

/** Text with its reading as ruby over the kanji; kana and punctuation stay plain. */
export function Ruby({ text, reading }: { text: string; reading: string }) {
  return rubyPairs(text, reading).map((pair, i) =>
    pair.reading ? (
      <ruby key={i}>
        {pair.base}
        <rt>{pair.reading}</rt>
      </ruby>
    ) : (
      pair.base
    ),
  )
}
