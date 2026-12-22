import { describe, expect, it } from 'vitest'
import { wordsInPlay } from '../src/components/ProofRun.tsx'
import {
  countedProofs,
  isTypedProof,
  pickScenario,
  proofScore,
  repeatedReplies,
  wordsUsed,
} from '../shared/proof.ts'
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

  it('picks the scenario that overlaps the learner phrases most', () => {
    const now = new Date(2026, 11, 14)
    expect(
      pickScenario(['Where is the nearest train station?', 'Where is the bathroom?'], now),
    ).toBe('Asking where something is')
    expect(pickScenario(['Water, please.', 'I would like the soup without onions.'], now)).toBe(
      'Ordering a drink at a cafe',
    )
    expect(pickScenario(['How much is this?', 'Do you accept credit cards?'], now)).toBe(
      'Shopping for a small gift',
    )
  })

  it('rotates through the scenarios by week when nothing overlaps', () => {
    const week = (day: number) => pickScenario(['xyz'], new Date(2026, 11, day))
    expect(week(20)).toBe(week(14))
    expect(week(21)).not.toBe(week(14))
  })

  it('counts the first proof of a week and the words used', () => {
    const p = (week_start: string, created_at: string) => ({ week_start, created_at })
    expect(
      countedProofs([p('w2', '2026-12-16'), p('w2', '2026-12-15'), p('w1', '2026-12-08')]).map(
        (x) => x.created_at,
      ),
    ).toEqual(['2026-12-15', '2026-12-08'])
    expect(
      wordsUsed([
        { used: ['a', 'b'], missed: ['c'] },
        { used: ['a'], missed: [] },
      ]),
    ).toEqual({
      used: 2,
      total: 3,
    })
    expect(wordsUsed([{ missed: ['c'] }])).toBeNull()
  })

  it('counts a word once across replies, ignores repeats and tapped replies, and labels a typed proof', () => {
    const turn = (text: string, used: string[], source?: 'voice' | 'typed' | 'assembled') => ({
      text,
      used,
      missed: [],
      ...(source ? { source } : {}),
    })
    const repeated = [
      turn('はじめまして', ['a']),
      turn('はじめまして。', ['a']),
      turn('こんにちは', ['b']),
    ]
    expect(wordsUsed(repeated)).toEqual({ used: 2, total: 2 })
    expect(repeatedReplies(repeated)).toEqual([false, true, false])
    const tapped = [turn('はじめまして', ['a'], 'assembled'), turn('こんにちは', ['b'], 'voice')]
    expect(wordsUsed(tapped)).toEqual({ used: 1, total: 1 })
    expect(isTypedProof(tapped)).toBe(true)
    expect(isTypedProof([turn('x', [], 'voice'), turn('y', [])])).toBe(false)
    expect(proofScore(tapped.map((t) => Object.assign({ match: 100 }, t)))).toBe(100)
  })
})
