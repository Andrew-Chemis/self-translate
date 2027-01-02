import type { LangCode } from './languages.ts'
import { latinWords } from './match.ts'
import { moraRomaji } from './romaji.ts'
import { displayWord } from './script.ts'
import { soundsOfWord } from './sounds.ts'
import type { GlossEntry } from './types.ts'

/** One tile of a word bank. `text` is what is assembled. */
export interface BankToken {
  id: string
  text: string
  /** Shown small under Japanese text; empty for the other languages. */
  romaji: string
}

const tile = (id: string, text: string, romaji = ''): BankToken => ({ id, text, romaji })

/** One sound as a tile. */
const soundTile = (lang: LangCode, id: string, unit: string): BankToken =>
  tile(id, unit, lang === 'ja' ? moraRomaji(unit) : '')

/** Common chunks that are not in the phrase, to be tapped by mistake. */
const CHUNK_DECOYS: Record<LangCode, readonly BankToken[]> = {
  ja: [
    tile('d1', 'ありがとう', 'arigatou'),
    tile('d2', 'お願いします', 'onegaishimasu'),
    tile('d3', 'どこですか', 'doko desu ka'),
    tile('d4', 'すみません', 'sumimasen'),
    tile('d5', '今日', 'kyou'),
    tile('d6', 'ください', 'kudasai'),
  ],
  es: [
    tile('d1', 'gracias'),
    tile('d2', 'por favor'),
    tile('d3', 'dónde está'),
    tile('d4', 'buenos días'),
    tile('d5', 'hoy'),
    tile('d6', 'mañana'),
  ],
  it: [
    tile('d1', 'grazie'),
    tile('d2', 'per favore'),
    tile('d3', "dov'è"),
    tile('d4', 'buongiorno'),
    tile('d5', 'oggi'),
    tile('d6', 'domani'),
  ],
}

/** Kana in rows, so a sound's neighbours are the other vowels of its row and its voiced or unvoiced twin. */
const KANA_ROWS = [
  'かきくけこ',
  'さしすせそ',
  'たちつてと',
  'なにぬねの',
  'はひふへほ',
  'まみむめも',
  'らりるれろ',
]
const VOICED_ROWS = ['がぎぐげご', 'ざじずぜぞ', 'だぢづでど', '', 'ばびぶべぼ', '', '']
const P_ROW = 'ぱぴぷぺぽ'
const VOWEL_ROW = 'あいうえお'

/** Sounds the ear mixes up with a kana: its voicing twin first, then the vowels beside it in its row. */
function kanaNeighbours(kana: string): string[] {
  const row = KANA_ROWS.findIndex((r, i) => [r, VOICED_ROWS[i] ?? ''].some((x) => x.includes(kana)))
  if (row < 0) return VOWEL_ROW.includes(kana) ? [...VOWEL_ROW].filter((k) => k !== kana) : []
  const plain = KANA_ROWS[row] as string
  const voiced = VOICED_ROWS[row] as string
  const index =
    [plain, voiced, row === 4 ? P_ROW : ''].map((r) => r.indexOf(kana)).find((i) => i >= 0) ?? 0
  const twins = [plain, voiced, row === 4 ? P_ROW : ''].map((r) => r[index] ?? '')
  const beside = [index - 1, index + 1].flatMap((i) => [plain[i] ?? '', voiced[i] ?? ''])
  return [...twins, ...beside].filter((k) => k !== '' && k !== kana)
}

type Twins = ReadonlyArray<readonly [string, string]>

/** Letters or letter groups the ear mixes up, per language; each pair swaps in either direction. */
const SOUND_TWINS: Partial<Record<LangCode, { consonants: Twins; vowels: Twins }>> = {
  es: {
    consonants: [
      ['p', 'b'],
      ['t', 'd'],
      ['c', 'g'],
      ['f', 'v'],
      ['m', 'n'],
      ['s', 'z'],
    ],
    vowels: [
      ['a', 'o'],
      ['e', 'i'],
      ['o', 'u'],
    ],
  },
  it: {
    consonants: [
      ['p', 'b'],
      ['t', 'd'],
      ['c', 'g'],
      ['f', 'v'],
      ['m', 'n'],
      ['s', 'z'],
      ['ci', 'chi'],
      ['gi', 'ghi'],
      ['sc', 's'],
      ['gn', 'n'],
      ['gl', 'l'],
    ],
    vowels: [
      ['a', 'o'],
      ['e', 'i'],
      ['o', 'u'],
    ],
  },
}

/** Syllables that differ from `syllable` by one consonant or one vowel. */
function syllableNeighbours(lang: LangCode, syllable: string): string[] {
  const twins = SOUND_TWINS[lang]
  if (!twins) return []
  const swap = (pairs: Twins) =>
    pairs.flatMap(([x, y]) => {
      const at = [syllable.indexOf(x), syllable.indexOf(y)].filter((i) => i >= 0)
      if (at.length === 0) return []
      const i = Math.min(...at)
      const [from, to] = syllable.startsWith(x, i) ? [x, y] : [y, x]
      return [syllable.slice(0, i) + to + syllable.slice(i + from.length)]
    })
  return [...swap(twins.consonants), ...swap(twins.vowels)].filter((t) => t !== syllable)
}

/** Sounds that are easy to confuse with `unit`: voicing and vowel neighbours, never the unit itself. */
export function similarSounds(lang: LangCode, unit: string): string[] {
  if (lang !== 'ja') return syllableNeighbours(lang, unit.toLowerCase())
  const [head = '', ...tail] = [...unit]
  return kanaNeighbours(head).map((k) => k + tail.join(''))
}

const SOUND_DECOYS: Record<LangCode, readonly string[]> = {
  ja: ['か', 'し', 'つ', 'の', 'ま', 'れ', 'ふ', 'ぞ'],
  es: ['ca', 'to', 'mi', 'ra', 'sol', 'pe'],
  it: ['ca', 'to', 'mi', 'ra', 'sol', 'pe'],
}

/** The words of each chunk of a phrase, as one tile per chunk in phrase order. */
function chunkTokens(lang: LangCode, gloss: readonly GlossEntry[]): BankToken[] {
  const glue = lang === 'ja' ? '' : ' '
  const chunks = new Map<number, GlossEntry[]>()
  for (const entry of gloss) chunks.set(entry.chunk, [...(chunks.get(entry.chunk) ?? []), entry])
  return [...chunks.entries()]
    .toSorted((a, b) => a[0] - b[0])
    .map(([index, entries]) =>
      tile(
        `c${index}`,
        entries.map((e) => e.word).join(glue),
        lang === 'ja' ? entries.map((e) => displayWord(e, 'romaji')).join(' ') : '',
      ),
    )
    .filter((t) => /[\p{L}\p{N}]/u.test(t.text))
}

/** The sounds of one word as tiles, in order. */
function soundTokens(lang: LangCode, entry: GlossEntry): BankToken[] {
  return soundsOfWord(lang, entry).map((unit, i) => soundTile(lang, `s${i}`, unit))
}

/** A small number from a string, so the same phrase always gets the same tiles in the same order. */
function seedOf(text: string): number {
  return [...text].reduce((n, ch) => (n * 31 + (ch.codePointAt(0) ?? 0)) % 2_147_483_647, 7)
}

/**
 * The correct tiles plus two decoys, in an order that is never the answer's: a rotation by a
 * seeded amount, then reversed when that still reads as the answer.
 */
function shuffled(
  lang: LangCode,
  correct: readonly BankToken[],
  decoys: readonly BankToken[],
  seed: string,
): BankToken[] {
  const key = (text: string): string => (lang === 'ja' ? text : latinWords(text).join(' '))
  const taken = new Set(correct.map((t) => key(t.text)))
  const extra = decoys.filter((d) => !taken.has(key(d.text)))
  const n = seedOf(seed)
  const picked = [extra[n % extra.length], extra[(n + 3) % extra.length]]
    .filter((t): t is BankToken => t !== undefined)
    .filter((t, i, all) => all.findIndex((o) => o.id === t.id) === i)
    .map((t) => tile(`x${t.id}`, t.text, t.romaji))
  const all = [...correct, ...picked]
  const turn = (n % Math.max(1, all.length - 1)) + 1
  let out = [...all.slice(turn), ...all.slice(0, turn)]
  if (out.every((t, i) => t === correct[i])) out = out.toReversed()
  return out
}

export function chunkBank(lang: LangCode, gloss: readonly GlossEntry[], seed: string): BankToken[] {
  return shuffled(lang, chunkTokens(lang, gloss), CHUNK_DECOYS[lang], seed)
}

export function soundBank(lang: LangCode, entry: GlossEntry): BankToken[] {
  const own = soundsOfWord(lang, entry)
  const near = own.flatMap((unit) => similarSounds(lang, unit))
  // The two decoys are the nearest-sounding ones; generic sounds fill in when there are fewer.
  const decoys = [...new Set([...near, ...SOUND_DECOYS[lang]])]
    .filter((u) => !own.includes(u))
    .slice(0, 2)
    .map((u, i) => soundTile(lang, `d${i}`, u))
  return shuffled(lang, soundTokens(lang, entry), decoys, entry.word)
}

/** The text a learner assembled from tiles. */
export function joinTokens(tokens: readonly BankToken[], glue: string): string {
  return tokens.map((t) => t.text).join(glue)
}

/** Tiles from the chunks of several phrases, each once, up to `max`, plus two decoys. */
export function phraseBank(
  lang: LangCode,
  glosses: ReadonlyArray<readonly GlossEntry[]>,
  seed: string,
  max = 10,
): BankToken[] {
  const seen = new Set<string>()
  const tiles = glosses
    .flatMap((gloss, i) =>
      chunkTokens(lang, gloss).map((t) => tile(`p${i}${t.id}`, t.text, t.romaji)),
    )
    .filter((t) => !seen.has(t.text) && seen.add(t.text))
    .slice(0, max)
  return shuffled(lang, tiles, CHUNK_DECOYS[lang], seed)
}
