import { describe, expect, it } from 'vitest'
import {
  SCRIPT_KEY,
  buildSentence,
  displayWord,
  loadScript,
  naturalParts,
  otherForms,
  scriptLang,
  sentenceParts,
} from '../src/lib/script.ts'
import type { GlossEntry } from '../shared/types.ts'

const g = (word: string, reading: string, romaji: string, chunk: number): GlossEntry => ({
  word,
  reading,
  romaji,
  meaning: '',
  chunk,
})

const gloss = [
  g('駅', 'えき', 'eki', 0),
  g('は', 'は', 'wa', 0),
  g('どこ', 'どこ', 'doko', 1),
  g('ですか', 'ですか', 'desu ka', 1),
  g('？', '', '', 1),
]
const natural = '駅はどこですか？'

describe('displayWord', () => {
  it('shows the word in kanji mode', () => {
    expect(displayWord(gloss[0] as GlossEntry, 'kanji')).toBe('駅')
  })
  it('falls back from kana to the word, and from romaji to reading then word', () => {
    expect(displayWord(g('？', '', '', 0), 'kana')).toBe('？')
    expect(displayWord(g('駅', 'えき', '', 0), 'romaji')).toBe('えき')
    expect(displayWord(g('？', '', '', 0), 'romaji')).toBe('？')
    expect(displayWord(g('駅', 'えき', 'eki', 0), 'romaji')).toBe('eki')
  })
  it('lists the other forms without repeats or blanks', () => {
    expect(otherForms(gloss[0] as GlossEntry, 'kanji')).toEqual(['えき', 'eki'])
    expect(otherForms(gloss[1] as GlossEntry, 'kanji')).toEqual(['wa'])
    expect(otherForms(gloss[4] as GlossEntry, 'kana')).toEqual([])
  })
})

describe('buildSentence', () => {
  it('keeps natural verbatim in kanji mode', () => {
    expect(buildSentence('駅は、どこですか？', gloss, 'kanji')).toBe('駅は、どこですか？')
  })
  it('joins words in a chunk and puts a space between chunks in kana mode', () => {
    expect(buildSentence(natural, gloss, 'kana')).toBe('えきは どこですか？')
  })
  it('puts a space between words in romaji mode and keeps punctuation attached', () => {
    expect(buildSentence(natural, gloss, 'romaji')).toBe('eki wa doko desu ka？')
  })
  it('falls back to natural with no gloss', () => {
    expect(buildSentence(natural, [], 'kana')).toBe(natural)
  })
})

describe('sentenceParts', () => {
  it('cuts natural into tappable words in kanji mode, verbatim', () => {
    const parts = sentenceParts(natural, gloss, 'kanji')
    expect(parts.map((p) => p.text).join('')).toBe(natural)
    expect(parts.filter((p) => p.word !== null).map((p) => p.word)).toEqual([0, 1, 2, 3])
  })
  it('keeps text between words as plain parts', () => {
    const parts = naturalParts('駅 は', [g('駅', '', '', 0), g('は', '', '', 1)])
    expect(parts).toEqual([
      { text: '駅', word: 0 },
      { text: ' ', word: null },
      { text: 'は', word: 1 },
    ])
  })
  it('returns the whole sentence when a word cannot be found', () => {
    expect(sentenceParts('x', [g('y', '', '', 0)], 'kanji')).toEqual([{ text: 'x', word: null }])
  })
  it('builds the parts from the gloss in romaji mode', () => {
    const parts = sentenceParts(natural, gloss, 'romaji')
    expect(parts.map((p) => p.text).join('')).toBe(buildSentence(natural, gloss, 'romaji'))
  })
})

describe('script preference', () => {
  it('loads a saved script and ignores junk or a broken store', () => {
    expect(loadScript({ getItem: (k) => (k === SCRIPT_KEY ? 'romaji' : null) })).toBe('romaji')
    expect(loadScript({ getItem: () => 'cyrillic' })).toBe('kanji')
    expect(
      loadScript({
        getItem: () => {
          throw new Error('denied')
        },
      }),
    ).toBe('kanji')
    expect(loadScript(null)).toBe('kanji')
  })
  it('tags romaji as ja-Latn', () => {
    expect(scriptLang('romaji', 'ja-JP')).toBe('ja-Latn')
    expect(scriptLang('kana', 'ja-JP')).toBe('ja-JP')
  })
})
