import { katakanaToHiragana } from './match.ts'

const ROWS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['あいうえお', ['a', 'i', 'u', 'e', 'o']],
  ['かきくけこ', ['ka', 'ki', 'ku', 'ke', 'ko']],
  ['さしすせそ', ['sa', 'shi', 'su', 'se', 'so']],
  ['たちつてと', ['ta', 'chi', 'tsu', 'te', 'to']],
  ['なにぬねの', ['na', 'ni', 'nu', 'ne', 'no']],
  ['はひふへほ', ['ha', 'hi', 'fu', 'he', 'ho']],
  ['まみむめも', ['ma', 'mi', 'mu', 'me', 'mo']],
  ['やゆよ', ['ya', 'yu', 'yo']],
  ['らりるれろ', ['ra', 'ri', 'ru', 're', 'ro']],
  ['わをん', ['wa', 'o', 'n']],
  ['がぎぐげご', ['ga', 'gi', 'gu', 'ge', 'go']],
  ['ざじずぜぞ', ['za', 'ji', 'zu', 'ze', 'zo']],
  ['だぢづでど', ['da', 'ji', 'zu', 'de', 'do']],
  ['ばびぶべぼ', ['ba', 'bi', 'bu', 'be', 'bo']],
  ['ぱぴぷぺぽ', ['pa', 'pi', 'pu', 'pe', 'po']],
]

const BASE = new Map<string, string>()
for (const [kana, romaji] of ROWS) [...kana].forEach((k, i) => BASE.set(k, romaji[i] as string))

const SMALL_Y: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o' }
const SMALL_VOWEL: Record<string, string> = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' }

/** Hepburn romaji of one mora (a kana, or a kana with a small kana), such as じ to ji and きゃ to kya. */
export function moraRomaji(mora: string): string {
  const kana = katakanaToHiragana(mora)
  if (kana === 'っ') return 'small tsu'
  if (kana === 'ー') return 'long vowel'
  const [head = '', tail = ''] = [...kana]
  const base = BASE.get(head)
  if (base === undefined) return kana
  if (tail === '') return base
  const y = SMALL_Y[tail]
  if (y !== undefined)
    return /^(sh|ch|j)i$/.test(base) ? `${base.slice(0, -1)}${y}` : `${base.slice(0, -1)}y${y}`
  const v = SMALL_VOWEL[tail]
  return v === undefined ? base : `${base.slice(0, -1)}${v}`
}

/** Romaji with the particle を as it is said, "o", whichever way the model or a stored row spells it. */
export function spokenRomaji(text: string): string {
  return text.replace(/(?<![\p{L}-])wo(?![\p{L}-])/giu, 'o')
}

/** Whether typed text is Latin letters only (romaji), with at least one letter. */
export function isRomajiInput(text: string): boolean {
  return /^[\p{Script=Latin}\s'’\-.,!?]+$/u.test(text) && /\p{Script=Latin}/u.test(text)
}

/**
 * Romaji with the spellings that vary removed, so "Ohayō", "ohayou" and "ohayo" agree, and the
 * particle spellings wo and o agree. Fold one word at a time: a long vowel is made inside a word,
 * never across a space.
 */
export function foldRomaji(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ou/g, 'o')
    .replace(/([aiueo])\1/g, '$1')
    .replace(/wo/g, 'o')
    .replace(/nn/g, 'n')
}

const FROM_ROMAJI = new Map<string, string>()
const ALIASES: Record<string, string> = {
  si: 'し',
  ti: 'ち',
  tu: 'つ',
  hu: 'ふ',
  zi: 'じ',
  sya: 'しゃ',
  syu: 'しゅ',
  syo: 'しょ',
  tya: 'ちゃ',
  tyu: 'ちゅ',
  tyo: 'ちょ',
  ja: 'じゃ',
  ju: 'じゅ',
  jo: 'じょ',
  jya: 'じゃ',
  jyu: 'じゅ',
  jyo: 'じょ',
}
for (const [kana] of ROWS) {
  for (const k of kana) {
    for (const small of ['', 'ゃ', 'ゅ', 'ょ']) {
      if (small !== '' && !/[きしちにひみりぎじびぴ]/.test(k)) continue
      const key = moraRomaji(k + small)
      if (!FROM_ROMAJI.has(key)) FROM_ROMAJI.set(key, k + small)
    }
  }
}
for (const [key, kana] of Object.entries(ALIASES)) FROM_ROMAJI.set(key, kana)

/**
 * Folded romaji as hiragana, so typed romaji can be compared in the same space as a spoken
 * transcript. Both sides of a comparison go through it, so it only has to be consistent.
 */
export function romajiToKana(romaji: string): string {
  let out = ''
  let i = 0
  while (i < romaji.length) {
    const here = romaji[i] as string
    const next = romaji[i + 1]
    if (next !== undefined && here === next && !'aiueon'.includes(here)) {
      out += 'っ'
      i += 1
      continue
    }
    const hit = [3, 2, 1].map((n) => romaji.slice(i, i + n)).find((chunk) => FROM_ROMAJI.has(chunk))
    if (hit !== undefined) {
      out += FROM_ROMAJI.get(hit)
      i += hit.length
    } else {
      out += here === 'n' ? 'ん' : here
      i += 1
    }
  }
  return out
}
