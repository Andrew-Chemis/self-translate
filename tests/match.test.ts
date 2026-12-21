import { describe, expect, it } from 'vitest'
import {
  glossIndexOf,
  katakanaToHiragana,
  lcsMarks,
  normalizeKana,
  scoreMatch,
  wordPercent,
  latinWords,
} from '../shared/match.ts'
import { gloss } from './fixtures/phrases.ts'

const station = {
  natural: '駅はどこですか。',
  gloss: [
    gloss('駅', 0, { reading: 'えき' }),
    gloss('は', 0, { reading: 'は' }),
    gloss('どこ', 0, { reading: 'どこ' }),
    gloss('ですか', 0, { reading: 'ですか' }),
    gloss('。'),
  ],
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
  it('does not tick a particle that only matches a character inside another word', () => {
    const target = {
      natural: '私は猫と犬が好きです',
      gloss: [
        gloss('私', 0, { reading: 'わたし' }),
        gloss('は', 0, { reading: 'は' }),
        gloss('猫', 1, { reading: 'ねこ' }),
        gloss('と', 1, { reading: 'と' }),
        gloss('犬', 1, { reading: 'いぬ' }),
        gloss('が', 2, { reading: 'が' }),
        gloss('好き', 2, { reading: 'すき' }),
        gloss('です', 2, { reading: 'です' }),
      ],
    }
    const wrong = scoreMatch('ja', target, 'こんにちは')
    expect(wrong.words.filter((w) => w.matched).length).toBe(0)
    const right = scoreMatch('ja', target, '私は猫と犬が好きです')
    expect(right.words.every((w) => w.matched)).toBe(true)
    expect(right.percent).toBe(100)
  })

  it('accepts a different form for each word in one transcript, from the same alignment', () => {
    const target = {
      natural: '今日駅',
      gloss: [gloss('今日', 0, { reading: 'きょう' }), gloss('駅', 0, { reading: 'えき' })],
    }
    for (const heard of ['今日えき', 'きょう駅', '今日駅', 'きょうえき']) {
      const r = scoreMatch('ja', target, heard)
      expect(r.percent, heard).toBe(100)
      expect(r.words.map((w) => w.matched)).toEqual([true, true])
    }
    const half = scoreMatch('ja', target, '今日')
    expect(half.words.map((w) => w.matched)).toEqual([true, false])
    expect(half.percent).toBeLessThan(100)
  })

  it('compares a word whose reading equals its surface once', () => {
    const kana = {
      natural: 'ありがとう',
      gloss: [gloss('ありがとう', 0, { reading: 'ありがとう' })],
    }
    expect(scoreMatch('ja', kana, 'ありがとう')).toEqual({
      percent: 100,
      words: [{ text: 'ありがとう', matched: true }],
    })
  })

  it('is 100 when the transcript is the target in kana, katakana or with punctuation', () => {
    expect(scoreMatch('ja', station, 'えきはどこですか').percent).toBe(100)
    expect(scoreMatch('ja', station, 'エキハドコデスカ。').percent).toBe(100)
  })

  it('scores a partial match and marks the missed word', () => {
    const r = scoreMatch('ja', station, 'えきはどこ')
    expect(r.percent).toBe(63)
    expect(r.words.map((w) => w.matched)).toEqual([true, true, true, false, null])
  })

  it('counts a transcript in kanji as a match, by surface form', () => {
    const r = scoreMatch('ja', station, '駅はどこですか')
    expect(r.percent).toBe(100)
    expect(r.words.map((w) => w.matched)).toEqual([true, true, true, true, null])
  })

  it('takes the better of the kana and surface comparisons for a mixed transcript', () => {
    // 駅 as kanji, the rest as kana: the surface form covers 駅, the readings cover the rest.
    const r = scoreMatch('ja', station, '駅はどこですか')
    const kana = scoreMatch('ja', station, 'えきはどこですか')
    expect(kana.percent).toBe(100)
    expect(r.percent).toBeGreaterThanOrEqual(kana.percent)
    const mixed = scoreMatch('ja', station, 'えきはどこです')
    expect(mixed.percent).toBeLessThan(100)
    expect(mixed.words[3]?.matched).toBe(false)
  })

  it('counts a word when either its reading or its surface form was heard', () => {
    const r = scoreMatch('ja', station, '駅 は どこ')
    expect(r.words.slice(0, 3).map((w) => w.matched)).toEqual([true, true, true])
    // The same words heard only as readings are still matched.
    const k = scoreMatch('ja', station, 'えき は どこ')
    expect(k.words.slice(0, 3).map((w) => w.matched)).toEqual([true, true, true])
  })

  it('does not call an unrelated kanji transcript a match', () => {
    const r = scoreMatch('ja', station, '私は学生です')
    expect(r.percent).toBeLessThan(50)
    expect(r.words[0]?.matched).toBe(false)
  })

  it('uses the word itself when an entry has no reading', () => {
    const r = scoreMatch(
      'ja',
      { natural: 'ありがとう', gloss: [gloss('ありがとう')] },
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

describe('wordPercent', () => {
  it('counts the ticks shown, not the characters', () => {
    const r = scoreMatch('ja', station, 'えきはどこ')
    expect(r.percent).toBe(63)
    expect(wordPercent(r.words)).toBe(75)
  })

  it('ignores words with nothing to compare and is 0 for none', () => {
    expect(wordPercent([{ text: '。', matched: null }])).toBe(0)
    expect(wordPercent([])).toBe(0)
    expect(wordPercent(scoreMatch('ja', station, '駅はどこですか').words)).toBe(100)
  })
})

describe('Italian match', () => {
  const target = {
    natural: "Dov'è la stazione più vicina?",
    gloss: [gloss("Dov'è"), gloss('la'), gloss('stazione'), gloss('più'), gloss('vicina')],
  }
  it('splits an elision into its two words on both sides', () => {
    expect(latinWords("Dov'è la città?")).toEqual(['dov', 'e', 'la', 'citta'])
    expect(latinWords('dov\u2019è')).toEqual(['dov', 'e'])
    expect(scoreMatch('it', target, "dov'è la stazione più vicina").percent).toBe(100)
    expect(scoreMatch('it', target, "dov'è la stazione").percent).toBe(67)
  })
  it("does not take dove for dov'è", () => {
    const bath = {
      natural: "Dov'è il bagno?",
      gloss: [gloss("Dov'è"), gloss('il'), gloss('bagno')],
    }
    const r = scoreMatch('it', bath, 'dove il bagno')
    expect(r.percent).toBeLessThan(100)
    expect(r.words[0]).toEqual({ text: "Dov'è", matched: false })
  })
  it('tells è from e when the transcript has accents, and stays lenient when it has none', () => {
    const apple = { natural: 'Questa è una mela.', gloss: [] }
    expect(scoreMatch('it', apple, 'questa e una mela').percent).toBe(100)
    expect(scoreMatch('it', apple, 'Questa è una mela').percent).toBe(100)
    const sentence = { natural: 'Questa è una città.', gloss: [] }
    const strict = scoreMatch('it', sentence, 'questa e una città')
    expect(strict.words.map((w) => w.matched)).toEqual([true, false, true, true])
    expect(scoreMatch('it', sentence, 'questa e una citta').percent).toBe(100)
    const why = scoreMatch('it', { natural: 'Perché no?', gloss: [] }, 'perche no più')
    expect(why.words[0]?.matched).toBe(false)
  })
})

describe('Spanish match', () => {
  const target = { natural: '¿Dónde está el baño?', gloss: [] }

  it('ignores accents, case and punctuation', () => {
    expect(latinWords('¿Dónde ESTÁ el baño?')).toEqual(['donde', 'esta', 'el', 'bano'])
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

describe('glossIndexOf', () => {
  const words = ['Me', 'gustan', 'los', 'gatos.'].map((text) => ({ text, matched: false }))

  it('finds the entry a word belongs to when an entry holds several words', () => {
    const entries = [gloss('Me gustan', 0), gloss('los', 1), gloss('gatos', 1)]
    expect(words.map((_, i) => glossIndexOf(words, i, entries))).toEqual([0, 0, 1, 2])
  })

  it('gives none when the entries do not cover the sentence', () => {
    expect(glossIndexOf(words, 1, [gloss('gustan', 0)])).toBe(-1)
    expect(glossIndexOf(words, -1, [])).toBe(-1)
  })
})
