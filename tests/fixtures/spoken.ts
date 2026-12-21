// The target-language direction: what the learner says (the "Water, please." entry of the lexicon)
// and the sentence for what they meant, which is not a sample phrase and so is kept here.
import type { LangCode } from '../../shared/languages.ts'
import type { Meaning, PhraseResult, Translation } from '../../shared/types.ts'
import { LEX, gloss, phraseResult } from './phrases.ts'

export const HEARD_ENGLISH = 'Water, please.'
export const MEANT_ENGLISH = 'Water, please, with no ice.'

export function meaningFixture(lang: LangCode): Meaning {
  const { natural, literal, gloss: entries } = LEX[HEARD_ENGLISH]![lang]
  const said = { natural, literal, gloss: entries }
  return { understood: true, english: HEARD_ENGLISH, ...said, corrected: said }
}

type Row = [word: string, meaning: string, chunk: number, reading?: string, romaji?: string]

const sentence = (natural: string, literal: string, rows: Row[]): Translation => ({
  natural,
  literal,
  gloss: rows.map(([word, meaning, chunk, reading = '', romaji = '']) =>
    gloss(word, chunk, { meaning, reading, romaji }),
  ),
})

const MEANT: Record<LangCode, Translation> = {
  ja: sentence('氷なしで水をください。', 'Ice without, water (object) please.', [
    ['氷', 'ice', 0, 'こおり', 'koori'],
    ['なし', 'without', 0, 'なし', 'nashi'],
    ['で', 'with', 0, 'で', 'de'],
    ['水', 'water', 1, 'みず', 'mizu'],
    ['を', '(object)', 1, 'を', 'o'],
    ['ください', 'please give', 2, 'ください', 'kudasai'],
    ['。', '', 2],
  ]),
  es: sentence('Agua sin hielo, por favor.', 'Water without ice, please.', [
    ['Agua', 'water', 0],
    ['sin', 'without', 1],
    ['hielo', 'ice', 1],
    ['por', 'for', 2],
    ['favor', 'favor', 2],
  ]),
  it: sentence("Un'acqua senza ghiaccio, per favore.", 'A water without ice, please.', [
    ["Un'acqua", 'a water', 0],
    ['senza', 'without', 1],
    ['ghiaccio', 'ice', 1],
    ['per', 'for', 2],
    ['favore', 'favor', 2],
  ]),
}

/** The translation of what the learner meant, as /api/phrases answers it. */
export const meantResult = (lang: LangCode, over: Partial<PhraseResult> = {}): PhraseResult => ({
  ...phraseResult(HEARD_ENGLISH, lang, over),
  english: MEANT_ENGLISH,
  ...MEANT[lang],
  timings: null,
})
