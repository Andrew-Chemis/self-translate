import { describe, expect, it } from 'vitest'
import { notHeardWords, scoreMatch, trailingMissFrom } from '../shared/match.ts'
import { foldRomaji, isRomajiInput, moraRomaji } from '../shared/romaji.ts'
import { scoreTyped } from '../shared/typed.ts'
import { build } from './fixtures/phrases.ts'

const nice = build('Could we have a table for two, please?', 'ja')

describe('romaji', () => {
  it('names a mora in Hepburn', () => {
    expect(['じ', 'し', 'ちゃ', 'きょ', 'つ', 'ふぁ', 'ン'].map(moraRomaji)).toEqual([
      'ji',
      'shi',
      'cha',
      'kyo',
      'tsu',
      'fa',
      'n',
    ])
  })

  it('recognises Latin-only input and folds long vowels and the particle o', () => {
    expect(isRomajiInput('Ohayou gozaimasu')).toBe(true)
    expect(isRomajiInput('おはよう')).toBe(false)
    expect(isRomajiInput('')).toBe(false)
    expect(foldRomaji('Ohayō')).toBe(foldRomaji('ohayou'))
    expect(foldRomaji('wo')).toBe(foldRomaji('o'))
  })
})

describe('typed Japanese', () => {
  it('matches romaji typed for the whole phrase', () => {
    const typed = 'futari-you no teeburu o onegai dekimasu ka'
    const result = scoreTyped('ja', nice, typed)
    expect(result.words.every((w) => w.matched === true)).toBe(true)
    expect(result.words[0]?.text).toBe('二人用')
  })

  it('marks the words left out, and leaves kana input to the ordinary match', () => {
    const result = scoreTyped('ja', nice, 'futari-you no teeburu')
    expect(notHeardWords(result.words)).toEqual(['を', 'お願い', 'できます', 'か'])
    expect(scoreTyped('ja', nice, 'ふたりよう')).toEqual(scoreMatch('ja', nice, 'ふたりよう'))
  })
})

describe('trailingMissFrom', () => {
  const w = (...m: Array<boolean | null>) => m.map((matched) => ({ text: 'x', matched }))
  it('finds where an attempt stopped', () => {
    expect(trailingMissFrom(w(true, true, false, false))).toBe(2)
    expect(trailingMissFrom(w(true, null, false))).toBe(2)
  })
  it('is -1 for a miss before a heard word, all heard, or nothing heard', () => {
    expect(trailingMissFrom(w(true, false, true))).toBe(-1)
    expect(trailingMissFrom(w(true, true))).toBe(-1)
    expect(trailingMissFrom(w(false, false))).toBe(-1)
  })
})
