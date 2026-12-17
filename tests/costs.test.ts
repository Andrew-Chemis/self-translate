import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL_ID } from '../server/config.ts'
import {
  CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN,
  CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN,
  POLLY_NEURAL_USD_PER_CHAR,
  TRANSCRIBE_STREAMING_USD_PER_SECOND,
  TYPICAL_SENTENCE,
  estimateCostPerSentence,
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
