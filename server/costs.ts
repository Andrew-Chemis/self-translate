import type { CostsSummary } from '../shared/types.ts'
import { DEFAULT_MODEL_ID } from './config.ts'

/**
 * Every price below is an estimate as of 2026-12-17 that the owner confirms against the AWS
 * pricing page named beside it. None was read from a live price list.
 */

/** https://aws.amazon.com/transcribe/pricing/ (streaming, first tier, 24 USD per 1000 minutes). Estimate. */
export const TRANSCRIBE_STREAMING_USD_PER_SECOND = 0.024 / 60

/** https://aws.amazon.com/polly/pricing/ (neural voices, 16 USD per 1M characters). Estimate. */
export const POLLY_NEURAL_USD_PER_CHAR = 16 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 5.5, input, 0.10 USD per 1M tokens). Estimate. */
export const CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN = 0.1 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 5.5, output, 0.50 USD per 1M tokens). Estimate. */
export const CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN = 0.5 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 4.5, input, 1 USD per 1M tokens). Estimate, 2026-12-17. */
const CLAUDE_HAIKU_4_5_INPUT_USD_PER_TOKEN = 1 / 1_000_000

/** https://aws.amazon.com/bedrock/pricing/ (Claude Haiku 4.5, output, 5 USD per 1M tokens). Estimate, 2026-12-17. */
const CLAUDE_HAIKU_4_5_OUTPUT_USD_PER_TOKEN = 5 / 1_000_000

const PRICE_DATE = '2026-12-17'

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

/** What one spoken Say it check uses: the recording, then one small model call on both texts. */
export const TYPICAL_CHECK = {
  recordingSeconds: 6,
  modelInputTokens: 600,
  /** The most the answer can be; thinking on Haiku 5.5 comes on top and is not measured yet. */
  modelOutputTokens: 300,
}

/** One weekly-proof turn: the learner's recording, one small model call, one Polly line. */
export const TYPICAL_PROOF_TURN = {
  recordingSeconds: 6,
  modelInputTokens: 1000,
  /** The most the answer can be; thinking on Haiku 5.5 comes on top and is not measured yet. */
  modelOutputTokens: 900,
  pollyChars: 40,
  pollyCalls: 1,
  /** The opening line plus one call per learner reply. */
  turnsPerProof: 4,
}

interface ModelPrice {
  /** Matched against the Bedrock model id, which may carry a region prefix and a version suffix. */
  pattern: RegExp
  /** A Bedrock id the pattern matches. */
  modelId: string
  label: string
  inputPerToken: number
  outputPerToken: number
}

const MODEL_PRICES: ReadonlyArray<ModelPrice> = [
  {
    pattern: /haiku[-._]?5[-._]5/i,
    modelId: 'anthropic.claude-haiku-5-5',
    label: 'Claude Haiku 5.5',
    inputPerToken: CLAUDE_HAIKU_5_5_INPUT_USD_PER_TOKEN,
    outputPerToken: CLAUDE_HAIKU_5_5_OUTPUT_USD_PER_TOKEN,
  },
  {
    pattern: /haiku[-._]?4[-._]5/i,
    modelId: 'anthropic.claude-haiku-4-5',
    label: 'Claude Haiku 4.5',
    inputPerToken: CLAUDE_HAIKU_4_5_INPUT_USD_PER_TOKEN,
    outputPerToken: CLAUDE_HAIKU_4_5_OUTPUT_USD_PER_TOKEN,
  },
]

function priceForModel(modelId: string): ModelPrice | null {
  return MODEL_PRICES.find((p) => p.pattern.test(modelId)) ?? null
}

/** The model line prices the configured model; an unlisted model shows its id and no price. */
export function estimateCostPerSentence(
  modelId: string = DEFAULT_MODEL_ID,
): CostsSummary['estimate'] {
  const t = TYPICAL_SENTENCE
  const price = priceForModel(modelId)
  const lines = [
    {
      label: 'Transcribe streaming',
      usd: t.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND,
    },
    { label: 'Polly neural', usd: t.pollyChars * t.pollyCalls * POLLY_NEURAL_USD_PER_CHAR },
    {
      label: price?.label ?? `${modelId} (no price listed)`,
      usd: price
        ? t.modelInputTokens * price.inputPerToken + t.modelOutputTokens * price.outputPerToken
        : 0,
    },
  ]
  return {
    perSentenceUsd: lines.reduce((sum, l) => sum + l.usd, 0),
    lines,
    modelId,
    modelPriced: price !== null,
    priceDate: PRICE_DATE,
  }
}

/** What today's counts cost at the estimates above; an example is a sentence without its recording. */
export function estimateSpendToday(
  counts: { sentences: number; checks: number; proofs: number; examples: number },
  modelId: string = DEFAULT_MODEL_ID,
): number | null {
  const check = estimateCostPerCheck(modelId)
  const proofTurn = estimateCostPerProofTurn(modelId)
  const sentence = estimateCostPerSentence(modelId)
  if (check === null || proofTurn === null) return null
  const recording = TYPICAL_SENTENCE.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND
  return (
    counts.sentences * sentence.perSentenceUsd +
    counts.checks * check +
    counts.proofs * proofTurn +
    counts.examples * (sentence.perSentenceUsd - recording)
  )
}

/** Cost of one spoken Say it check with the longest answer on the given model; null for an unlisted model. */
export function estimateCostPerCheck(modelId: string = DEFAULT_MODEL_ID): number | null {
  const price = priceForModel(modelId)
  if (!price) return null
  const t = TYPICAL_CHECK
  return (
    t.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND +
    t.modelInputTokens * price.inputPerToken +
    t.modelOutputTokens * price.outputPerToken
  )
}

/** Cost of one weekly-proof turn with the longest answer on the given model; null for an unlisted model. */
export function estimateCostPerProofTurn(modelId: string = DEFAULT_MODEL_ID): number | null {
  const price = priceForModel(modelId)
  if (!price) return null
  const t = TYPICAL_PROOF_TURN
  return (
    t.recordingSeconds * TRANSCRIBE_STREAMING_USD_PER_SECOND +
    t.pollyChars * t.pollyCalls * POLLY_NEURAL_USD_PER_CHAR +
    t.modelInputTokens * price.inputPerToken +
    t.modelOutputTokens * price.outputPerToken
  )
}

/** The model lines the docs quote, keyed by a Bedrock id each one matches. */
export const PRICED_MODELS = MODEL_PRICES.map(({ label, modelId }) => ({ label, modelId }))
