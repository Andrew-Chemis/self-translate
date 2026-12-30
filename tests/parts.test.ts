import { describe, expect, it } from 'vitest'
import { attemptParts, partFromId, partId, partsOfPhrase } from '../shared/parts.ts'
import { gloss } from './fixtures/phrases.ts'

const water = {
  natural: '水をください。',
  gloss: [
    gloss('水', 0, { reading: 'みず', meaning: 'water' }),
    gloss('を', 0, { reading: 'を', meaning: '(object)' }),
    gloss('ください', 0, { reading: 'ください', meaning: 'please' }),
    gloss('。'),
  ],
}

describe('partsOfPhrase', () => {
  it('lists each word, then its sounds, and skips punctuation', () => {
    const ids = partsOfPhrase('ja', water).map((p) => p.id)
    expect(ids.slice(0, 3)).toEqual(['ja:w:水', 'ja:s:み', 'ja:s:ず'])
    expect(ids).toContain('ja:w:ください')
    expect(ids).not.toContain('ja:w:。')
    expect(partsOfPhrase('ja', water).map((p) => p.position)).toEqual(ids.map((_, i) => i))
  })

  it('names Spanish syllables with their accents', () => {
    const ids = partsOfPhrase('es', { gloss: [gloss('Gustaría')] }).map((p) => p.id)
    expect(ids).toEqual(['es:w:gustaría', 'es:s:gus', 'es:s:ta', 'es:s:rí', 'es:s:a'])
    expect(partId('es', 'sound', 'rí')).toBe('es:s:rí')
  })
})

describe('Italian parts', () => {
  it('keeps the apostrophe of an elided word and lowercases a capital accent', () => {
    const ids = partsOfPhrase('it', { gloss: [gloss('Dov\u2019è'), gloss('È')] }).map((p) => p.id)
    expect(ids).toContain("it:w:dov'è")
    expect(ids).toContain('it:w:è')
    expect(ids).toContain('it:s:dov')
  })
})

describe('attemptParts', () => {
  it('marks everything heard when the phrase was said whole', () => {
    const r = attemptParts('ja', water, '水をください')
    expect(r.missedIds).toEqual([])
    expect(r.heardIds).toHaveLength(r.parts.length)
  })

  it('misses the word and the sound that were not heard', () => {
    const itsu = { natural: 'いつ', gloss: [gloss('いつ', 0, { reading: 'いつ' })] }
    const r = attemptParts('ja', itsu, 'い')
    expect(r.missedIds.toSorted()).toEqual(['ja:s:つ', 'ja:w:いつ'])
    expect(r.heardIds).toEqual(['ja:s:い'])
  })
})

describe('partFromId', () => {
  it('reads back what a part id says', () => {
    expect(partFromId(partId('ja', 'word', '水'))).toMatchObject({ kind: 'word', surface: '水' })
    expect(partFromId("it:w:dov'è")).toMatchObject({ lang: 'it', surface: "dov'è" })
    expect(partFromId('ja:s:つ')).toMatchObject({ lang: 'ja', kind: 'sound', surface: 'つ' })
  })
})
