import { describe, expect, it } from 'vitest'
import { scenarioFor, wordsInPlay } from '../src/components/ProofRun.tsx'
import { gloss } from './fixtures/phrases.ts'

const phrase = (key: string, words: string[]) => ({
  key,
  lang: 'es' as const,
  english: 'x',
  translation: { natural: words.join(' '), literal: '', gloss: words.map((w) => gloss(w)) },
  timings: null,
  getAudio: async () => '',
})

describe('proof setup', () => {
  it('lists each word of the learner phrases once', () => {
    const words = wordsInPlay([
      phrase('a', ['Agua', 'por', 'favor']),
      phrase('b', ['Agua', 'fría']),
    ])
    expect(words.map((w) => w.id)).toEqual(['es:w:agua', 'es:w:por', 'es:w:favor', 'es:w:fría'])
  })

  it('keeps one scenario through a week and changes it the next', () => {
    const monday = scenarioFor(new Date(2026, 11, 14))
    expect(scenarioFor(new Date(2026, 11, 20))).toBe(monday)
    expect(scenarioFor(new Date(2026, 11, 21))).not.toBe(monday)
  })
})
