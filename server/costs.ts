import type { CostsSummary } from '../shared/types.ts'

/**
 * Every price below is an estimate as of 2026-12-17 that the owner confirms against the AWS
 * pricing page named beside it. None was read from a live price list.
 */

/** https://aws.amazon.com/transcribe/pricing/ (streaming, first tier, 24 USD per 1000 minutes). Estimate. */
export const TRANSCRIBE_STREAMING_USD_PER_SECOND = 0.024 / 60

/** https://aws.amazon.com/polly/pricing/ (neural voices, 16 USD per 1M characters). Estimate. */
export const POLLY_NEURAL_USD_PER_CHAR = 16 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 5.5, input, 1 USD per 1M tokens). Estimate. */
export const CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN = 1 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 5.5, output, 5 USD per 1M tokens). Estimate. */
export const CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN = 5 / 1_000_000

export const PRICE_DATE = '2026-12-17'

/** What one typical spoken sentence uses; measured figures replace these after a live week. */
export const TYPICAL_SENTENCE = {
  recordingSeconds: 6,
  /** Characters of the translated text sent to Polly. */
  pollyChars: 40,
  /** Audio and word marks are two billed calls over the same text. */
  pollyCalls: 2,
  modelInputTokens: 400,
  modelOutputTokens: 500,
}

export function estimateCostPerSentence(): CostsSummary['estimate'] {
  const t = TYPICAL_SENTENCE
  const lines = [
    {
      label: 'Transcribe streaming',
      usd: t.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND,
    },
    { label: 'Polly neural', usd: t.pollyChars * t.pollyCalls * POLLY_NEURAL_USD_PER_CHAR },
    {
      label: 'Claude Haiku 5.5',
      usd:
        t.modelInputTokens * CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN +
        t.modelOutputTokens * CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN,
    },
  ]
  return {
    perSentenceUsd: lines.reduce((sum, l) => sum + l.usd, 0),
    lines,
    priceDate: PRICE_DATE,
  }
}
