/** A run of text and its reading; `reading` is null where the text needs none. */
export interface RubyPair {
  base: string
  reading: string | null
}

const KANJI = /[\u3400-\u9fff\u3005]/u
const TRAILING = /[\p{P}\p{S}\s]+$/u

/** Katakana as hiragana, so a reading written in either matches the text. */
function fold(ch: string): string {
  const code = ch.charCodeAt(0)
  return code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : ch
}

/**
 * Splits a word and its reading into ruby pairs: kana the two share at the start and the end
 * stay plain, and only the kanji run in between carries the reading (好き, すき gives 好 over す,
 * then き). Where trimming leaves nothing sensible, the whole word takes the whole reading.
 */
export function rubyPairs(text: string, reading: string): RubyPair[] {
  const tail = TRAILING.exec(text)?.[0] ?? ''
  const word = tail ? text.slice(0, text.length - tail.length) : text
  const out = rubyCore(word, reading.trim())
  if (tail) out.push({ base: tail, reading: null })
  return out.length > 0 ? out : [{ base: text, reading: null }]
}

function rubyCore(word: string, reading: string): RubyPair[] {
  if (!word) return []
  if (!KANJI.test(word) || !reading) return [{ base: word, reading: null }]
  const w = [...word]
  const r = [...reading]
  let head = 0
  while (head < w.length && head < r.length) {
    const ch = w[head] as string
    if (KANJI.test(ch) || fold(ch) !== fold(r[head] as string)) break
    head++
  }
  let end = 0
  while (end < w.length - head && end < r.length - head) {
    const ch = w[w.length - 1 - end] as string
    if (KANJI.test(ch) || fold(ch) !== fold(r[r.length - 1 - end] as string)) break
    end++
  }
  const base = w.slice(head, w.length - end).join('')
  const sound = r.slice(head, r.length - end).join('')
  if (!base || !sound || !KANJI.test(base)) return [{ base: word, reading }]
  const pairs: RubyPair[] = []
  if (head > 0) pairs.push({ base: w.slice(0, head).join(''), reading: null })
  pairs.push({ base, reading: sound })
  if (end > 0) pairs.push({ base: w.slice(w.length - end).join(''), reading: null })
  return pairs
}
