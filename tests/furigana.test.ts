import { describe, expect, it } from 'vitest'
import { rubyPairs } from '../shared/furigana.ts'

describe('rubyPairs', () => {
  it('puts the reading over the kanji and leaves okurigana plain', () => {
    expect(rubyPairs('好き', 'すき')).toEqual([
      { base: '好', reading: 'す' },
      { base: 'き', reading: null },
    ])
  })

  it('trims a shared kana prefix and suffix', () => {
    expect(rubyPairs('お願い', 'おねがい')).toEqual([
      { base: 'お', reading: null },
      { base: '願', reading: 'ねが' },
      { base: 'い', reading: null },
    ])
  })

  it('reads a katakana reading against hiragana text', () => {
    expect(rubyPairs('水を', 'ミズヲ')).toEqual([
      { base: '水', reading: 'ミズ' },
      { base: 'を', reading: null },
    ])
  })

  it('leaves kana-only words and words with no reading alone', () => {
    expect(rubyPairs('ください', 'ください')).toEqual([{ base: 'ください', reading: null }])
    expect(rubyPairs('猫', '')).toEqual([{ base: '猫', reading: null }])
  })

  it('keeps trailing punctuation outside the ruby', () => {
    expect(rubyPairs('猫。', 'ねこ')).toEqual([
      { base: '猫', reading: 'ねこ' },
      { base: '。', reading: null },
    ])
  })

  it('falls back to one ruby over the word when trimming leaves nothing', () => {
    expect(rubyPairs('今日', 'きょう')).toEqual([{ base: '今日', reading: 'きょう' }])
    expect(rubyPairs('大人しい', 'おとなしい')).toEqual([
      { base: '大人', reading: 'おとな' },
      { base: 'しい', reading: null },
    ])
  })
})
