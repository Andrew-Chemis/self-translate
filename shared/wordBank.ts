import type { LangCode } from './languages.ts'
import { soundsOfWord } from './sounds.ts'
import type { GlossEntry } from './types.ts'

/** One tile of a word bank. `text` is what is assembled; the other fields are only for showing it. */
export interface BankToken {
  id: string
  text: string
  reading: string
  romaji: string
}

const tile = (id: string, text: string, reading = '', romaji = ''): BankToken => ({
  id,
  text,
  reading,
  romaji,
})

const SOUND_DECOYS: Record<LangCode, readonly string[]> = {
  ja: ['か', 'し', 'つ', 'の', 'ま', 'れ', 'ふ', 'ぞ'],
  es: ['ca', 'to', 'mi', 'ra', 'sol', 'pe'],
}

/** The sounds of one word as tiles, in order. */
function soundTokens(lang: LangCode, entry: GlossEntry): BankToken[] {
  return soundsOfWord(lang, entry).map((unit, i) => tile(`s${i}`, unit, unit))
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
  correct: readonly BankToken[],
  decoys: readonly BankToken[],
  seed: string,
): BankToken[] {
  const taken = new Set(correct.map((t) => t.text))
  const extra = decoys.filter((d) => !taken.has(d.text))
  const n = seedOf(seed)
  const picked = [extra[n % extra.length], extra[(n + 3) % extra.length]]
    .filter((t): t is BankToken => t !== undefined)
    .filter((t, i, all) => all.findIndex((o) => o.id === t.id) === i)
    .map((t) => tile(`x${t.id}`, t.text, t.reading, t.romaji))
  const all = [...correct, ...picked]
  const turn = (n % Math.max(1, all.length - 1)) + 1
  let out = [...all.slice(turn), ...all.slice(0, turn)]
  if (out.every((t, i) => t === correct[i])) out = out.toReversed()
  return out
}

export function soundBank(lang: LangCode, entry: GlossEntry): BankToken[] {
  const decoys = SOUND_DECOYS[lang].map((u, i) => tile(`d${i}`, u, u))
  return shuffled(soundTokens(lang, entry), decoys, entry.word)
}

/** The text a learner assembled from tiles. */
export function joinTokens(tokens: readonly BankToken[], glue: string): string {
  return tokens.map((t) => t.text).join(glue)
}
