import { LANG_CODES } from '../shared/languages.ts'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'

/** Every sample phrase in every language, with room to regenerate a few. */
const EXAMPLE_CAP_DEFAULT = SAMPLE_PHRASES.length * LANG_CODES.length + 24

export interface Caps {
  perUser: number
  total: number
  anonymous: number
}

export interface ServerConfig {
  region: string
  modelId: string
  /** Sentences (translate and speak). */
  caps: Caps
  /** Transcribe presigns. */
  presignCaps: Caps
  /** Say it's meaning check; its own counter, so it never drains the sentence pool. */
  checkCaps: Caps
  /** Proof role-play turns; each model call counts one, so a proof of four calls counts four. */
  proofCaps: Caps
  /** Server-cached example phrases; separate from the anonymous sentence cap. */
  exampleCaps: Caps
  backendUrl: string
  publishableKey: string
  presignExpirySeconds: number
  /** Requests a minute per client IP on the paid endpoints; 0 turns the limit off. */
  ipRequestsPerMinute: number
  /** Anonymous sentences per client IP per day, per server instance; 0 turns it off. */
  anonymousSentencePerIpDaily: number
  /** Anonymous /api/check calls per client IP per day, per server instance; 0 turns it off. */
  anonymousCheckPerIpDaily: number
  /** Anonymous proof turns per client IP per day, per server instance: one proof is four calls. */
  anonymousProofPerIpDaily: number
  /** Saved phrases one user may keep, up to the 300 the database allows; saving past it shows the result without storing it. */
  maxSavedPhrases: number
}

export const DEFAULT_MODEL_ID = 'anthropic.claude-haiku-5-5'
const DEFAULT_MAX_SAVED_PHRASES = 300
const DEFAULT_REGION = 'us-west-2'

/** The most a day of any paid use outside production, where the counters are separate. */
const PREVIEW_CAP = 20

function intFromEnv(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const environment = env.AMPLIFY_ENVIRONMENT_NAME ?? 'production'
  const cap = (value: string | undefined, fallback: number) =>
    intFromEnv(value, environment === 'production' ? fallback : Math.min(fallback, PREVIEW_CAP))
  return {
    region: env.AWS_REGION || env.AWS_DEFAULT_REGION || DEFAULT_REGION,
    modelId: env.TRANSLATE_MODEL_ID || DEFAULT_MODEL_ID,
    caps: {
      perUser: cap(env.CAP_PER_USER_DAILY, 30),
      total: cap(env.CAP_TOTAL_DAILY, 600),
      anonymous: cap(env.CAP_ANONYMOUS_DAILY, 150),
    },
    presignCaps: {
      perUser: cap(env.CAP_PRESIGN_PER_USER_DAILY, 60),
      total: cap(env.CAP_PRESIGN_TOTAL_DAILY, 1200),
      anonymous: cap(env.CAP_PRESIGN_ANONYMOUS_DAILY, 300),
    },
    checkCaps: {
      perUser: cap(env.CAP_CHECK_PER_USER_DAILY, 60),
      total: cap(env.CAP_CHECK_TOTAL_DAILY, 600),
      anonymous: cap(env.CAP_CHECK_ANONYMOUS_DAILY, 150),
    },
    proofCaps: {
      perUser: cap(env.CAP_PROOF_PER_USER_DAILY, 24),
      total: cap(env.CAP_PROOF_TOTAL_DAILY, 400),
      anonymous: cap(env.CAP_PROOF_ANONYMOUS_DAILY, 100),
    },
    exampleCaps: {
      perUser: cap(env.CAP_EXAMPLE_DAILY, EXAMPLE_CAP_DEFAULT),
      total: cap(env.CAP_EXAMPLE_DAILY, EXAMPLE_CAP_DEFAULT),
      anonymous: cap(env.CAP_EXAMPLE_DAILY, EXAMPLE_CAP_DEFAULT),
    },
    backendUrl: env.AMPLIFY_BACKEND_URL ?? '',
    publishableKey: env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ipRequestsPerMinute: intFromEnv(env.RATE_LIMIT_PER_IP_PER_MINUTE, 20),
    anonymousSentencePerIpDaily: intFromEnv(env.CAP_ANONYMOUS_PER_IP_DAILY, 40),
    anonymousCheckPerIpDaily: intFromEnv(env.CAP_CHECK_ANONYMOUS_PER_IP_DAILY, 30),
    anonymousProofPerIpDaily: intFromEnv(env.CAP_PROOF_ANONYMOUS_PER_IP_DAILY, 10),
    maxSavedPhrases: intFromEnv(env.MAX_SAVED_PHRASES, DEFAULT_MAX_SAVED_PHRASES),
    presignExpirySeconds: Math.min(60, Math.max(15, intFromEnv(env.PRESIGN_EXPIRY_SECONDS, 60))),
  }
}

/** Bedrock region: BEDROCK_REGION, then AWS_REGION, then the default. */
export function bedrockRegion(env: NodeJS.ProcessEnv = process.env): string {
  return env.BEDROCK_REGION || env.AWS_REGION || env.AWS_DEFAULT_REGION || DEFAULT_REGION
}
