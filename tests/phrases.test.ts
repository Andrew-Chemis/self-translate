import { describe, expect, it } from 'vitest'
import { MAX_ENGLISH_CHARS } from '../shared/languages.ts'
import {
  DIFFICULTIES,
  DIFFICULTY_KEY,
  SAMPLE_PHRASES,
  findPhrase,
  loadDifficulty,
  phrasesAt,
  pickPhrases,
} from '../shared/phrases.ts'

describe('sample phrase catalogue', () => {
  it('has unique, stable-looking ids', () => {
    const ids = SAMPLE_PHRASES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of SAMPLE_PHRASES) {
      expect(s.id).toMatch(/^[bec]-[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(s.id.length).toBeLessThanOrEqual(80)
      expect(s.id[0]).toBe(s.level[0])
    }
  })

  it('has the three levels at their sizes', () => {
    expect(DIFFICULTIES).toEqual(['beginner', 'everyday', 'challenge'])
    expect(phrasesAt('beginner').length).toBeGreaterThanOrEqual(12)
    expect(phrasesAt('everyday').length).toBeGreaterThanOrEqual(12)
    expect(phrasesAt('challenge').length).toBeGreaterThanOrEqual(8)
    for (const level of DIFFICULTIES) expect(phrasesAt(level).length).toBeGreaterThan(3)
  })

  it('keeps every sentence non-empty, unique and under the length limit', () => {
    const texts = SAMPLE_PHRASES.map((s) => s.english)
    expect(new Set(texts).size).toBe(texts.length)
    for (const t of texts) {
      expect(t.trim()).toBe(t)
      expect(t.length).toBeGreaterThan(0)
      expect(t.length).toBeLessThanOrEqual(MAX_ENGLISH_CHARS)
    }
  })

  it('finds only known ids', () => {
    expect(findPhrase('b-nice-to-meet-you')?.english).toBe('Nice to meet you.')
    expect(findPhrase('0')).toBeUndefined()
    expect(findPhrase(0)).toBeUndefined()
    expect(findPhrase(undefined)).toBeUndefined()
  })
})

describe('pickPhrases', () => {
  const seeded = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  it('returns three distinct phrases of the level', () => {
    const picked = pickPhrases('everyday', 3, [], seeded(7))
    expect(picked).toHaveLength(3)
    expect(new Set(picked.map((p) => p.id)).size).toBe(3)
    for (const p of picked) expect(p.level).toBe('everyday')
  })

  it('avoids the phrases already on screen', () => {
    const first = pickPhrases('beginner', 3, [], seeded(3))
    for (let seed = 1; seed < 30; seed++) {
      const next = pickPhrases(
        'beginner',
        3,
        first.map((p) => p.id),
        seeded(seed),
      )
      expect(next.some((p) => first.some((f) => f.id === p.id))).toBe(false)
    }
  })

  it('falls back to the whole level when too few others remain', () => {
    const all = phrasesAt('challenge').map((p) => p.id)
    expect(pickPhrases('challenge', 3, all, seeded(5))).toHaveLength(3)
  })
})

describe('difficulty preference', () => {
  it('defaults to beginner and ignores unknown values', () => {
    expect(DIFFICULTY_KEY).toBe('self-translate.difficulty')
    expect(loadDifficulty(null)).toBe('beginner')
    expect(loadDifficulty({ getItem: () => 'expert' })).toBe('beginner')
    expect(loadDifficulty({ getItem: () => 'challenge' })).toBe('challenge')
    expect(
      loadDifficulty({
        getItem: () => {
          throw new Error('denied')
        },
      }),
    ).toBe('beginner')
  })
})
