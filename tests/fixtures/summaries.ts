// Typed API summaries shared by the unit suite and the screenshot suite's mock layer, so a field
// added to the type breaks both until the fixture is updated.
import type { CostsSummary, UsageSummary } from '../../shared/types.ts'

export function usageFixture(over: Partial<UsageSummary> = {}): UsageSummary {
  return { used: 0, limit: 30, remaining: 30, ...over }
}

export function costsFixture(over: Partial<CostsSummary> = {}): CostsSummary {
  return {
    day: '2026-12-17',
    today: { sentences: 41, recordings: 18, examples: 6, checks: 12, proofs: 3 },
    limits: {
      sentencesPerUser: 30,
      sentencesAnonymous: 20,
      sentencesTotal: 200,
      recordingsTotal: 150,
      examplesTotal: 60,
      checksTotal: 100,
      proofsTotal: 400,
    },
    todayUsd: 0.31,
    estimate: {
      perSentenceUsd: 0.00233,
      lines: [
        { label: 'Transcribe streaming', usd: 0.0024 },
        { label: 'Polly neural', usd: 0.00128 },
        { label: 'Claude Haiku 5.5', usd: 0.00029 },
      ],
      modelId: 'us.anthropic.claude-haiku-5-5-v1:0',
      modelPriced: true,
      priceDate: '2026-12-17',
    },
    ...over,
  }
}
