import { describe, expect, it } from 'vitest'
import { filterPhrases } from '../src/lib/phrases.ts'
import type { PhraseRow } from '../shared/types.ts'

function row(over: Partial<PhraseRow>): PhraseRow {
  return {
    id: 'x',
    target_lang: 'ja',
    english: 'Where is the station?',
    natural_text: '駅はどこですか？',
    literal_text: 'Station topic where is?',
    gloss: [{ word: '駅', reading: 'えき', romaji: 'eki', meaning: 'station' }],
    voice_id: 'Kazuha',
    practice_again: false,
    created_at: '2026-12-16T00:00:00Z',
    last_practiced_at: null,
    ...over,
  }
}

const rows = [
  row({ id: '1' }),
  row({
    id: '2',
    english: 'I like coffee',
    natural_text: 'コーヒーが好きです',
    gloss: [],
    practice_again: true,
  }),
  row({
    id: '3',
    target_lang: 'es',
    english: 'Where is the library?',
    natural_text: '¿Dónde está la biblioteca?',
    gloss: [],
  }),
]
const base = { query: '', practiceAgainOnly: false, lang: 'all' as const }

describe('filterPhrases', () => {
  it('returns everything for an empty filter', () => {
    expect(filterPhrases(rows, base)).toHaveLength(3)
  })

  it('searches English, the target text and gloss entries, ignoring case', () => {
    expect(filterPhrases(rows, { ...base, query: 'COFFEE' }).map((r) => r.id)).toEqual(['2'])
    expect(filterPhrases(rows, { ...base, query: 'コーヒー' }).map((r) => r.id)).toEqual(['2'])
    expect(filterPhrases(rows, { ...base, query: 'eki' }).map((r) => r.id)).toEqual(['1'])
  })

  it('filters by practice-again and by language', () => {
    expect(filterPhrases(rows, { ...base, practiceAgainOnly: true }).map((r) => r.id)).toEqual([
      '2',
    ])
    expect(filterPhrases(rows, { ...base, lang: 'es' }).map((r) => r.id)).toEqual(['3'])
  })
})
