import { describe, expect, it } from 'vitest'
import {
  CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN,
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
