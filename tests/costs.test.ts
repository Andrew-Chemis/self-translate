import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL_ID } from '../server/config.ts'
import {
  CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN,
  CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN,
  POLLY_NEURAL_USD_PER_CHAR,
  TRANSCRIBE_STREAMING_USD_PER_SECOND,
  TYPICAL_SENTENCE,
  estimateCostPerSentence,
  estimateSpendToday,
} from '../server/costs.ts'

describe('estimateCostPerSentence', () => {
  it('sums its three lines from the constants', () => {
    const e = estimateCostPerSentence()
    expect(e.lines.map((l) => l.label)).toEqual([
      'Transcribe streaming',
      'Polly neural',
      'Claude Haiku 5.5',
    ])
    expect(e.lines[0]?.usd).toBeCloseTo(
      TYPICAL_SENTENCE.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND,
    )
    expect(e.lines[1]?.usd).toBeCloseTo(
      TYPICAL_SENTENCE.pollyChars * TYPICAL_SENTENCE.pollyCalls * POLLY_NEURAL_USD_PER_CHAR,
    )
    expect(e.lines[2]?.usd).toBeGreaterThan(
      TYPICAL_SENTENCE.modelInputTokens * CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN,
    )
    expect(e.perSentenceUsd).toBeCloseTo(e.lines.reduce((a, l) => a + l.usd, 0))
    expect(e.priceDate).toBe('2026-12-17')
  })
})

describe('estimateCostPerSentence by model', () => {
  const tokens = TYPICAL_SENTENCE.modelInputTokens + 5 * TYPICAL_SENTENCE.modelOutputTokens

  it('prices Haiku 5.5 at its list price of 0.10 and 0.50 USD per million tokens', () => {
    expect(CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN * 1_000_000).toBeCloseTo(0.1)
    expect(CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN * 1_000_000).toBeCloseTo(0.5)
    const e = estimateCostPerSentence('anthropic.claude-haiku-5-5')
    expect(e.lines[2]?.usd).toBeCloseTo(
      (TYPICAL_SENTENCE.modelInputTokens * 0.1 + TYPICAL_SENTENCE.modelOutputTokens * 0.5) /
        1_000_000,
    )
  })

  it('prices the default model as Haiku 5.5 and names it', () => {
    const e = estimateCostPerSentence()
    expect(e.modelId).toBe(DEFAULT_MODEL_ID)
    expect(e.modelPriced).toBe(true)
    expect(e.lines[2]?.label).toBe('Claude Haiku 5.5')
  })

  it('matches Haiku 4.5 through a region prefix and a version suffix', () => {
    const e = estimateCostPerSentence('us.anthropic.claude-haiku-4-5-20251001-v1:0')
    expect(e.lines[2]?.label).toBe('Claude Haiku 4.5')
    expect(e.lines[2]?.usd).toBeCloseTo(tokens / 1_000_000)
    expect(e.modelId).toBe('us.anthropic.claude-haiku-4-5-20251001-v1:0')
  })

  it('shows an unlisted model by id with no price rather than a wrong one', () => {
    const e = estimateCostPerSentence('anthropic.claude-other-1')
    expect(e.modelPriced).toBe(false)
    expect(e.lines[2]?.label).toContain('anthropic.claude-other-1')
    expect(e.lines[2]?.usd).toBe(0)
  })
})

describe('Haiku 4.5 against Haiku 5.5', () => {
  const m55 = estimateCostPerSentence('anthropic.claude-haiku-5-5')
  const m45 = estimateCostPerSentence('us.anthropic.claude-haiku-4-5-20251001-v1:0')

  it('prices the model line at exactly ten times for 4.5, and the total differs', () => {
    const a = m45.lines[2]?.usd as number
    const b = m55.lines[2]?.usd as number
    expect(a / b).toBeCloseTo(10, 6)
    expect(m45.perSentenceUsd).toBeGreaterThan(m55.perSentenceUsd)
    expect(m45.perSentenceUsd - m55.perSentenceUsd).toBeCloseTo(a - b, 10)
    expect(m45.perSentenceUsd.toFixed(4)).not.toBe(m55.perSentenceUsd.toFixed(4))
  })

  it('tells the two models apart whichever way the id is written', () => {
    for (const id of [
      'anthropic.claude-haiku-4-5',
      'claude-haiku-4.5',
      'global.anthropic.claude-haiku-4-5-20251001-v1:0',
    ]) {
      expect(estimateCostPerSentence(id).lines[2]?.label).toBe('Claude Haiku 4.5')
    }
    for (const id of [
      'anthropic.claude-haiku-5-5',
      'us.anthropic.claude-haiku-5-5-v1:0',
      'claude-haiku-5.5',
    ]) {
      expect(estimateCostPerSentence(id).lines[2]?.label).toBe('Claude Haiku 5.5')
    }
  })
})

describe('proof estimate', () => {
  it('prices one proof turn above a check and the proof as four turns', async () => {
    const { estimateCostPerCheck, estimateCostPerProofTurn, TYPICAL_PROOF_TURN } =
      await import('../server/costs.ts')
    const id = 'anthropic.claude-haiku-5-5'
    expect(estimateCostPerProofTurn(id)).toBeGreaterThan(estimateCostPerCheck(id) as number)
    expect(estimateCostPerProofTurn('unlisted-model')).toBeNull()
    expect(TYPICAL_PROOF_TURN.turnsPerProof).toBe(4)
  })
})

describe('estimateSpendToday', () => {
  it('prices the day from the same per-item estimates, and is null for an unpriced model', () => {
    const counts = { sentences: 10, checks: 5, proofs: 4, examples: 2 }
    const total = estimateSpendToday(counts, 'anthropic.claude-haiku-5-5')
    expect(total).toBeGreaterThan(
      10 * estimateCostPerSentence('anthropic.claude-haiku-5-5').perSentenceUsd,
    )
    expect(estimateSpendToday({ sentences: 0, checks: 0, proofs: 0, examples: 0 })).toBe(0)
    expect(estimateSpendToday(counts, 'anthropic.claude-other-1')).toBeNull()
  })
})
