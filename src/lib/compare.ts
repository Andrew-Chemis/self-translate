import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import {
  accentStrict,
  latinTokens,
  normalizeKana,
  tokenKey,
  type MatchTarget,
} from '../../shared/match.ts'
import { hasJapanese } from '../../shared/sounds.ts'
import type { GlossEntry } from '../../shared/types.ts'
import { chunkForms, type Script } from '../../shared/script.ts'

/**
 * Where a piece stands against the other sentence: in it (`kept`), in it at another place
 * (`moved`), only in the natural sentence (`missing`) or only in the learner's (`extra`). Null for
 * punctuation.
 */
type UnitStatus = 'kept' | 'moved' | 'missing' | 'extra' | null

/** One piece of a sentence: a run of Japanese words in one chunk, or a Spanish or Italian word. */
export interface CompareUnit {
  text: string
  /** Romaji of a Japanese piece shown in kanji or kana; otherwise empty. */
  reading: string
  meaning: string
  status: UnitStatus
  /** The chunk it belongs to, or -1 for text no gloss entry accounts for. */
  chunk: number
  entries: GlossEntry[]
  /** Indices of those entries in the gloss. */
  words: number[]
}

export interface Comparison {
  /** The learner's sentence. */
  said: CompareUnit[]
  /** The natural way to say what they meant. */
  natural: CompareUnit[]
  /** Anything but punctuation, accents typed without and kanji against kana differs. */
  differs: boolean
  /** Gloss indices of the natural sentence's words the learner did not say. */
  missedWords: number[]
  /** Share of the natural sentence's words the learner said, 0 to 100. */
  percent: number
}

/** The smallest thing matched: a Japanese gloss entry or a Spanish or Italian token. */
interface Atom {
  /** Any of these being equal makes two atoms the same word. */
  keys: string[]
  status: UnitStatus
}

const same = (a: Atom, b: Atom): boolean => a.keys.some((k) => b.keys.includes(k))

/** Index pairs of one longest common subsequence under `same`. */
function commonPairs(a: readonly Atom[], b: readonly Atom[]): Array<[number, number]> {
  const table = Array.from({ length: a.length + 1 }, () =>
    Array.from<number>({ length: b.length + 1 }).fill(0),
  )
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] = same(a[i]!, b[j]!)
        ? table[i + 1]![j + 1]! + 1
        : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (same(a[i]!, b[j]!)) pairs.push([i++, j++])
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++
    else j++
  }
  return pairs
}

/** The unused run of two or three atoms from `start` that together spell `whole`. */
function runSpelling(whole: Atom, many: readonly Atom[], start: number): Atom[] | null {
  const run: Atom[] = []
  let spellings = ['']
  for (let i = start; i < Math.min(start + 3, many.length); i++) {
    const atom = many[i]!
    if (atom.status !== null) return null
    run.push(atom)
    spellings = spellings.flatMap((s) => atom.keys.map((k) => s + k))
    if (run.length > 1 && spellings.some((s) => whole.keys.includes(s))) return run
  }
  return null
}

/** Keeps a run of words on one side that together spell one word on the other, as なし|で and なしで. */
function joinRuns(one: readonly Atom[], many: readonly Atom[]): void {
  for (const whole of one) {
    for (let i = 0; i < many.length && whole.status === null; i++) {
      const run = runSpelling(whole, many, i)
      if (!run) continue
      whole.status = 'kept'
      for (const atom of run) atom.status = 'kept'
    }
  }
}

/** One result for both sentences: in order first, then anywhere, and what is left is in one only. */
function align(said: Atom[], natural: Atom[]): void {
  for (const [i, j] of commonPairs(said, natural)) {
    said[i]!.status = 'kept'
    natural[j]!.status = 'kept'
  }
  joinRuns(said, natural)
  joinRuns(natural, said)
  for (const atom of natural) {
    if (atom.status !== null) continue
    const other = said.find((s) => s.status === null && same(s, atom))
    if (other) other.status = atom.status = 'moved'
  }
  for (const atom of said) atom.status ??= 'extra'
  for (const atom of natural) atom.status ??= 'missing'
}

const PARTICLES = new Set('は が を に で と の も へ や か ね よ から まで より'.split(' '))
/** English prepositions a Japanese gloss lists after their noun. */
const LEADING = new Set(['without', 'with', 'from', 'until', 'for', 'about', 'like', 'than'])

/** The English of some words of one chunk: particles and grammar notes left out where others say it. */
function chunkMeaning(lang: LangCode, entries: readonly GlossEntry[]): string {
  if (!LANGUAGES[lang].hasReadings) return entries.map((e) => e.meaning).join(' ')
  const content = entries.filter((e) => !PARTICLES.has(e.word) && !e.meaning.startsWith('('))
  const words = (content.length > 0 ? content : entries).map(
    (e) => e.meaning.replace(/\s*\([^)]*\)$/, '') || e.meaning,
  )
  return [
    ...words.filter((w) => LEADING.has(w.toLowerCase())),
    ...words.filter((w) => !LEADING.has(w.toLowerCase())),
  ].join(' ')
}

/** A Japanese word of one side, with what to show for it. */
interface KanaAtom extends Atom {
  entry: GlossEntry
  /** Index in the gloss, or -1 for text no gloss entry accounts for. */
  index: number
}

const kanaKeys = (entry: GlossEntry): string[] => [
  ...new Set([normalizeKana(entry.word), normalizeKana(entry.reading)].filter(Boolean)),
]

const kanaAtoms = (gloss: readonly GlossEntry[]): KanaAtom[] =>
  gloss.flatMap((entry, index) => {
    const keys = kanaKeys(entry)
    return keys.length > 0 ? [{ entry, index, keys, status: null }] : []
  })

/**
 * The words the learner's own Japanese holds, for when the model wrote it differently: a gloss
 * word counts only where its surface or reading is in the text, and the text left over is shown as
 * written.
 */
function atomsFromText(text: string, gloss: readonly GlossEntry[]): KanaAtom[] {
  const chars = [...normalizeKana(text)]
  const used = chars.map(() => false)
  const found: Array<{ at: number; atom: KanaAtom }> = []
  const find = (form: string[], from: number): number => {
    for (let at = from; at + form.length <= chars.length; at++) {
      if (form.every((c, i) => chars[at + i] === c && !used[at + i])) return at
    }
    return -1
  }
  let cursor = 0
  for (const atom of kanaAtoms(gloss)) {
    for (const key of atom.keys) {
      const form = [...key]
      let at = find(form, cursor)
      if (at < 0) at = find(form, 0)
      if (at < 0) continue
      used.fill(true, at, at + form.length)
      cursor = at + form.length
      // Shown in the writing the learner used, so a kana answer does not gain kanji.
      const asKana = key !== normalizeKana(atom.entry.word)
      found.push({
        at,
        atom: { ...atom, entry: asKana ? { ...atom.entry, word: atom.entry.reading } : atom.entry },
      })
      break
    }
  }
  for (let at = 0; at < chars.length; at++) {
    if (used[at]) continue
    let end = at
    while (end < chars.length && !used[end]) end++
    const word = chars.slice(at, end).join('')
    const entry = { word, reading: word, romaji: '', meaning: '', chunk: -1 }
    found.push({ at, atom: { entry, index: -1, keys: [word], status: null } })
    at = end - 1
  }
  return found.toSorted((a, b) => a.at - b.at).map((f) => f.atom)
}

/** Runs of words with one chunk and one status, so a unit is never half missing. */
function kanaUnits(atoms: readonly KanaAtom[], script: Script): CompareUnit[] {
  const runs: KanaAtom[][] = []
  for (const atom of atoms) {
    const last = runs.at(-1)
    const prev = last?.[0]
    if (prev && prev.entry.chunk === atom.entry.chunk && prev.status === atom.status) {
      last.push(atom)
    } else runs.push([atom])
  }
  return runs.map((run) => {
    const entries = run.map((a) => a.entry)
    const romaji = entries.map((e) => e.romaji || e.reading || e.word).join(' ')
    const spelledOnly = entries.every((e) => e.chunk < 0)
    return {
      text: chunkForms(entries, script, true).headline,
      reading: script === 'romaji' || spelledOnly ? '' : romaji,
      meaning: chunkMeaning('ja', entries),
      status: run[0]!.status,
      chunk: entries[0]!.chunk,
      entries,
      words: run.map((a) => a.index).filter((i) => i >= 0),
    }
  })
}

/** A sentence's words as written, each with the gloss entries its tokens come from. */
interface LatinWord {
  text: string
  atoms: Array<Atom & { token: string; index: number }>
}

function latinSentence(text: string, gloss: readonly GlossEntry[], strict: boolean): LatinWord[] {
  const glossed = gloss.flatMap((entry, index) =>
    latinTokens(entry.word).map((token) => ({
      keys: [tokenKey(token, false)],
      status: null,
      index,
    })),
  )
  const words = text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({
      text: word,
      atoms: latinTokens(word).map((token) => ({
        token,
        keys: [tokenKey(token, strict)],
        status: null as UnitStatus,
        index: -1,
      })),
    }))
  const atoms = words.flatMap((w) => w.atoms)
  const folded = atoms.map((a) => ({ keys: [tokenKey(a.token, false)], status: null }))
  for (const [i, j] of commonPairs(folded, glossed)) atoms[i]!.index = glossed[j]!.index
  return words
}

const statusOf = (atoms: readonly Atom[]): UnitStatus =>
  atoms.length === 0
    ? null
    : (atoms.find((a) => a.status === 'missing' || a.status === 'extra')?.status ??
      (atoms.some((a) => a.status === 'moved') ? 'moved' : 'kept'))

function latinUnits(
  lang: LangCode,
  words: readonly LatinWord[],
  gloss: readonly GlossEntry[],
): CompareUnit[] {
  return words.map((word) => {
    const indices = [...new Set(word.atoms.map((a) => a.index).filter((i) => i >= 0))]
    const entries = indices.map((i) => gloss[i]!)
    return {
      text: word.text,
      reading: '',
      meaning: chunkMeaning(lang, entries),
      status: statusOf(word.atoms),
      chunk: entries[0]?.chunk ?? -1,
      entries,
      words: indices,
    }
  })
}

/**
 * The learner's sentence against the natural one. `text` is what they said or typed; where it is
 * not in the target script (romaji) the model's writing of it, `translation`, stands in.
 */
export function compareSentences(
  lang: LangCode,
  said: { text: string; translation: MatchTarget },
  natural: MatchTarget,
  script: Script,
): Comparison {
  let saidUnits: () => CompareUnit[]
  let naturalUnits: () => CompareUnit[]
  let saidAtoms: Atom[]
  let naturalAtoms: Atom[]
  if (LANGUAGES[lang].hasReadings) {
    const { text, translation } = said
    const rewritten =
      hasJapanese(text) && normalizeKana(text) !== normalizeKana(translation.natural)
    const a = rewritten ? atomsFromText(text, translation.gloss) : kanaAtoms(translation.gloss)
    const b = kanaAtoms(natural.gloss)
    saidAtoms = a
    naturalAtoms = b
    saidUnits = () => kanaUnits(a, script)
    naturalUnits = () => kanaUnits(b, script)
  } else {
    // The learner's side decides whether accents count, for both sentences.
    const strict = accentStrict(lang, said.text)
    const a = latinSentence(said.text, said.translation.gloss, strict)
    const b = latinSentence(natural.natural, natural.gloss, strict)
    saidAtoms = a.flatMap((w) => w.atoms)
    naturalAtoms = b.flatMap((w) => w.atoms)
    saidUnits = () => latinUnits(lang, a, said.translation.gloss)
    naturalUnits = () => latinUnits(lang, b, natural.gloss)
  }
  align(saidAtoms, naturalAtoms)
  const units = { said: saidUnits(), natural: naturalUnits() }
  const compared = naturalAtoms.length
  const missing = naturalAtoms.filter((a) => a.status === 'missing').length
  return {
    ...units,
    differs: [...saidAtoms, ...naturalAtoms].some((a) => a.status !== 'kept'),
    missedWords: units.natural.filter((u) => u.status === 'missing').flatMap((u) => u.words),
    percent: compared === 0 ? 0 : Math.round((100 * (compared - missing)) / compared),
  }
}

const bare = (text: string): string => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

/** What the learner left out, neighbours of one chunk together, each with its reading and English. */
export function missingParts(lang: LangCode, units: readonly CompareUnit[]) {
  const groups: CompareUnit[][] = []
  units.forEach((u, i) => {
    if (u.status !== 'missing') return
    const prev = units[i - 1]
    if (prev?.status === 'missing' && prev.chunk === u.chunk) groups.at(-1)!.push(u)
    else groups.push([u])
  })
  return groups.map((group) => {
    const reading = group.map((u) => u.reading).filter(Boolean)
    const meaning = chunkMeaning(
      lang,
      group.flatMap((u) => u.entries),
    )
    return {
      text: bare(group.map((u) => u.text).join(LANGUAGES[lang].hasReadings ? '' : ' ')),
      note: [reading.join(' '), meaning].filter(Boolean).join(', '),
    }
  })
}
