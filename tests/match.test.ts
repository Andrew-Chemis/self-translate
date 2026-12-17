import { describe, expect, it } from 'vitest'
import {
  katakanaToHiragana,
  lcsMarks,
  normalizeKana,
  scoreMatch,
  spanishWords,
} from '../shared/match.ts'
import type { GlossEntry } from '../shared/types.ts'

const g = (word: string, reading: string): GlossEntry => ({
  word,
  reading,
  romaji: '',
  meaning: '',
  chunk: 0,
})

const station = {
  natural: '駅はどこですか。',
  gloss: [g('駅', 'えき'), g('は', 'は'), g('どこ', 'どこ'), g('ですか', 'ですか'), g('。', '')],
}

describe('kana normalization', () => {
  it('folds katakana to hiragana', () => {
    expect(katakanaToHiragana('コーヒー')).toBe('こーひー')
    expect(normalizeKana('ラーメン')).toBe('らーめん')
  })

  it('strips punctuation, spaces and folds full-width forms', () => {
    expect(normalizeKana('えき は、どこ ですか？')).toBe('えきはどこですか')
    expect(normalizeKana('ｱｲｳ!')).toBe('あいう')
  })
})

describe('lcsMarks', () => {
  it('marks the elements of a that are in a longest common subsequence', () => {
    expect(lcsMarks([...'abcd'], [...'acd'])).toEqual([true, false, true, true])
    expect(lcsMarks([...'abc'], [])).toEqual([false, false, false])
  })
})

describe('Japanese match', () => {
  it('is 100 when the transcript is the target in kana, katakana or with punctuation', () => {
    expect(scoreMatch('ja', station, 'えきはどこですか').percent).toBe(100)
    expect(scoreMatch('ja', station, 'エキハドコデスカ。').percent).toBe(100)
  })

  it('scores a partial match and marks the missed word', () => {
    const r = scoreMatch('ja', station, 'えきはどこ')
    expect(r.percent).toBe(63)
    expect(r.words.map((w) => w.matched)).toEqual([true, true, true, false, null])
  })

  it('lowers the score when the transcript has kanji for a kana target', () => {
    const r = scoreMatch('ja', station, '駅はどこですか')
    expect(r.percent).toBeLessThan(100)
    expect(r.percent).toBeGreaterThan(50)
    expect(r.words[0]).toEqual({ text: '駅', matched: false })
  })

  it('uses the word itself when an entry has no reading', () => {
    const r = scoreMatch(
      'ja',
      { natural: 'ありがとう', gloss: [g('ありがとう', '')] },
      'ありがとう',
    )
    expect(r.percent).toBe(100)
  })

  it('scores nothing heard as 0 and everything missed', () => {
    const r = scoreMatch('ja', station, '')
    expect(r.percent).toBe(0)
    expect(r.words.map((w) => w.matched)).toEqual([false, false, false, false, null])
  })
})

describe('Spanish match', () => {
  const target = { natural: '¿Dónde está el baño?', gloss: [] }

  it('ignores accents, case and punctuation', () => {
    expect(spanishWords('¿Dónde ESTÁ el baño?')).toEqual(['donde', 'esta', 'el', 'bano'])
    expect(scoreMatch('es', target, 'donde esta el bano').percent).toBe(100)
  })

  it('scores partial matches by words and marks the missed ones', () => {
    const r = scoreMatch('es', target, 'donde el bano')
    expect(r.percent).toBe(75)
    expect(r.words).toEqual([
      { text: '¿Dónde', matched: true },
      { text: 'está', matched: false },
      { text: 'el', matched: true },
      { text: 'baño?', matched: true },
    ])
  })

  it('penalises extra words in the transcript', () => {
    expect(scoreMatch('es', target, 'donde esta el bano por favor').percent).toBe(67)
  })

  it('scores an unrelated transcript at 0', () => {
    expect(scoreMatch('es', target, 'buenos dias').percent).toBe(0)
  })
})
