import { describe, expect, it } from 'vitest'
import { compareUnits, missingParts } from '../src/lib/compare.ts'
import { ownPhraseKey } from '../src/lib/learnKey.ts'
import type { LangCode } from '../shared/languages.ts'
import { MEANT_ENGLISH, meaningFixture, meantResult } from './fixtures/spoken.ts'

function sides(lang: LangCode) {
  const said = meaningFixture(lang)
  if (!said.understood) throw new Error('fixture')
  const meant = meantResult(lang)
  expect(meant.english).toBe(MEANT_ENGLISH)
  return {
    yours: compareUnits(lang, said, meant.natural, 'kanji'),
    theirs: compareUnits(lang, meant, said.natural, 'kanji'),
  }
}

describe('what was said beside what was meant', () => {
  it('marks Japanese by chunk and names the missing one with its reading and meaning', () => {
    const { yours, theirs } = sides('ja')
    expect(yours.map((u) => [u.text, u.matched])).toEqual([
      ['水を', true],
      ['ください', true],
    ])
    expect(theirs.map((u) => [u.text, u.matched])).toEqual([
      ['氷なしで', false],
      ['水を', true],
      ['ください', true],
    ])
    expect(missingParts(theirs)).toEqual([
      { text: '氷なしで', note: 'koori nashi de, ice without with' },
    ])
  })

  it.each([
    ['es', ['sin', 'hielo'], ['without', 'ice']],
    ['it', ['senza', 'ghiaccio'], ['without', 'ice']],
  ] as const)('marks %s by word', (lang, words, meanings) => {
    const { theirs } = sides(lang)
    expect(missingParts(theirs)).toEqual(words.map((text, i) => ({ text, note: meanings[i] })))
  })

  it('keys a sentence of the learner apart from the sample phrases', () => {
    expect(ownPhraseKey('水をください')).toBe('own:水をください')
  })
})
