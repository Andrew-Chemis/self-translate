import { describe, expect, it } from 'vitest'
import { sampleFix } from '../server/sampleFixes.ts'
import { LANG_CODES } from '../shared/languages.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'
import { naturalParts } from '../shared/script.ts'
import { scoreTyped } from '../shared/typed.ts'

const fixes = LANG_CODES.flatMap((lang) =>
  SAMPLE_PHRASES.flatMap(({ id }) => {
    const fix = sampleFix(lang, id)
    return fix ? [{ lang, id, fix }] : []
  }),
)

describe('sampleFixes', () => {
  it('has all 21 under phrase ids the app knows', () => {
    expect(fixes).toHaveLength(21)
  })

  it.each(fixes)('$lang $id: the gloss covers the sentence in order', ({ fix }) => {
    const parts = naturalParts(fix.natural, fix.gloss)
    expect(parts).not.toBeNull()
    const rest = (parts ?? []).filter((p) => p.word === null).map((p) => p.text)
    expect(rest.join('')).toMatch(/^[\p{P}\s]*$/u)
  })

  it.each(fixes)('$lang $id: is in plain English', ({ fix }) => {
    for (const text of [fix.literal, ...fix.gloss.map((g) => g.meaning)])
      expect(text).not.toMatch(/\b[A-Z]{3,}\b/)
  })

  it.each(fixes.filter((f) => f.lang === 'ja'))('$id: its romaji is a full match', ({ fix }) => {
    const typed = fix.gloss.map((g) => g.romaji).join(' ')
    expect(scoreTyped('ja', fix, typed).percent).toBe(100)
  })
})
