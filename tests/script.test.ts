import { describe, expect, it } from 'vitest'
import {
  buildSentence,
  chunkForms,
  displayWord,
  naturalParts,
  otherForms,
  scriptLang,
  sentenceParts,
} from '../shared/script.ts'
import { spokenRomaji } from '../shared/romaji.ts'
import type { GlossEntry } from '../shared/types.ts'
import { gloss } from './fixtures/phrases.ts'

const entries = [
  gloss('駅', 0, { reading: 'えき', romaji: 'eki' }),
  gloss('は', 0, { reading: 'は', romaji: 'wa' }),
  gloss('どこ', 1, { reading: 'どこ', romaji: 'doko' }),
  gloss('ですか', 1, { reading: 'ですか', romaji: 'desu ka' }),
  gloss('？', 1),
]
const natural = '駅はどこですか？'

describe('displayWord', () => {
  it('shows the word in kanji mode', () => {
    expect(displayWord(entries[0] as GlossEntry, 'kanji')).toBe('駅')
  })
  it('falls back from kana to the word, and from romaji to reading then word', () => {
    expect(displayWord(gloss('？', 0, { reading: '', romaji: '' }), 'kana')).toBe('？')
    expect(displayWord(gloss('駅', 0, { reading: 'えき', romaji: '' }), 'romaji')).toBe('えき')
    expect(displayWord(gloss('？', 0, { reading: '', romaji: '' }), 'romaji')).toBe('？')
    expect(displayWord(gloss('駅', 0, { reading: 'えき', romaji: 'eki' }), 'romaji')).toBe('eki')
  })
  it('lists the other forms without repeats or blanks', () => {
    expect(otherForms(entries[0] as GlossEntry, 'kanji')).toEqual(['えき', 'eki'])
    expect(otherForms(entries[1] as GlossEntry, 'kanji')).toEqual(['wa'])
    expect(otherForms(entries[4] as GlossEntry, 'kana')).toEqual([])
  })
})

describe('the particle を in romaji', () => {
  const wo = gloss('を', 0, { reading: 'を', romaji: 'wo' })

  it('reads "o", as it is said, in the word, the sentence and the hint', () => {
    expect(displayWord(wo, 'romaji')).toBe('o')
    expect(otherForms(wo, 'kanji')).toEqual(['o'])
    const mizu = gloss('水', 0, { reading: 'みず', romaji: 'mizu' })
    expect(buildSentence('水を', [mizu, wo], 'romaji')).toBe('mizu o')
    expect(chunkForms([mizu, wo], 'kanji', true).others).toContain('mizu o')
  })

  it('changes only the particle', () => {
    expect(spokenRomaji('mizu wo, kudasai')).toBe('mizu o, kudasai')
    for (const word of ['wo-kingu', 'wōtā', 'two', 'woku']) expect(spokenRomaji(word)).toBe(word)
  })
})

describe('buildSentence', () => {
  it('keeps natural verbatim in kanji mode', () => {
    expect(buildSentence('駅は、どこですか？', entries, 'kanji')).toBe('駅は、どこですか？')
  })
  it('joins words in a chunk and puts a space between chunks in kana mode', () => {
    expect(buildSentence(natural, entries, 'kana')).toBe('えきは どこですか？')
  })
  it('puts a space between words in romaji mode and keeps punctuation attached', () => {
    expect(buildSentence(natural, entries, 'romaji')).toBe('eki wa doko desu ka？')
  })
  it('falls back to natural with no gloss', () => {
    expect(buildSentence(natural, [], 'kana')).toBe(natural)
  })
})

describe('sentenceParts', () => {
  it('cuts natural into tappable words in kanji mode, verbatim', () => {
    const parts = sentenceParts(natural, entries, 'kanji')
    expect(parts.map((p) => p.text).join('')).toBe(natural)
    expect(parts.filter((p) => p.word !== null).map((p) => p.word)).toEqual([0, 1, 2, 3])
  })
  it('keeps text between words as plain parts', () => {
    const parts = naturalParts('駅 は', [
      gloss('駅', 0, { reading: '', romaji: '' }),
      gloss('は', 1, { reading: '', romaji: '' }),
    ])
    expect(parts).toEqual([
      { text: '駅', word: 0 },
      { text: ' ', word: null },
      { text: 'は', word: 1 },
    ])
  })
  it('returns the whole sentence when a word cannot be found', () => {
    expect(sentenceParts('x', [gloss('y', 0, { reading: '', romaji: '' })], 'kanji')).toEqual([
      { text: 'x', word: null },
    ])
  })
  it('builds the parts from the gloss in romaji mode', () => {
    const parts = sentenceParts(natural, entries, 'romaji')
    expect(parts.map((p) => p.text).join('')).toBe(buildSentence(natural, entries, 'romaji'))
  })
})

describe('script preference', () => {
  it('tags romaji as ja-Latn', () => {
    expect(scriptLang('romaji', 'ja-JP')).toBe('ja-Latn')
    expect(scriptLang('kana', 'ja-JP')).toBe('ja-JP')
  })
})
