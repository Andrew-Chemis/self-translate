import type { LangCode } from './languages.ts'

export interface GlossEntry {
  word: string
  reading: string
  romaji: string
  meaning: string
  /** 0-based speakable phrase this word belongs to; consecutive entries share a chunk. */
  chunk: number
}

/** A span of the sentence audio, in milliseconds from its start. */
export interface Span {
  startMs: number
  endMs: number
}

export interface Timings {
  /** One span per gloss entry, in gloss order. */
  words: Span[]
  /** One span per chunk, indexed by chunk number. */
  chunks: Span[]
  /** True when the spans come from character length, not Polly speech marks. */
  estimated: boolean
}

export interface Translation {
  natural: string
  literal: string
  gloss: GlossEntry[]
}

/**
 * What something said in the target language means, or that no sentence could be made out. The
 * translation is the sentence as said; `corrected` is the natural way to say its English.
 */
export type Meaning =
  | { understood: false }
  | ({ understood: true; english: string; corrected: Translation } & Translation)

export interface PhraseResult extends Translation {
  /** Null when the phrase was not saved (anonymous try-it, or a failed save). */
  id: string | null
  saved: boolean
  warning?: string
  target_lang: LangCode
  english: string
  voice_id: string
  /** Base64-encoded MP3; empty when speech failed (see audio_failed). */
  audio_mp3: string
  /** Null when there is no audio or no gloss to time. */
  timings: Timings | null
  /** The translation is real but the audio could not be made; retry through /api/speech. */
  audio_failed?: boolean
}

export interface PhraseRow {
  id: string
  natural_text: string
  literal_text: string
  gloss: GlossEntry[]
  timings: Timings | null
  target_lang: LangCode
  english: string
  voice_id: string
  practice_again: boolean
  created_at: string
  last_practiced_at: string | null
  /** Times Build up finished or Compare played. */
  practice_count: number
  /** Review interval in days: 0 before the first grade, then 1 to 60. */
  interval_days: number
  /** When the phrase is due again; null until it is first graded. */
  next_review_at: string | null
}

export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'cap_user'
  | 'cap_total'
  | 'cap_anonymous'
  | 'cap_example'
  | 'cap_ip'
  | 'rate_limited'
  | 'refused'
  | 'translate_failed'
  | 'check_failed'
  | 'proof_failed'
  | 'speech_failed'
  | 'transcribe_unavailable'
  | 'internal'

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string }
}

export interface BackendConfig {
  url: string
  publishableKey: string
}

export interface UsageSummary {
  used: number
  limit: number
  remaining: number
}

export interface CostsSummary {
  /** UTC day the counts cover, yyyy-mm-dd. */
  day: string
  today: {
    sentences: number
    recordings: number
    examples: number
    checks: number
    proofs: number
  }
  limits: {
    sentencesPerUser: number
    sentencesAnonymous: number
    sentencesTotal: number
    recordingsTotal: number
    examplesTotal: number
    checksTotal: number
    proofsTotal: number
  }
  /**
   * Upper-bound spend for today's counts at list prices: sentences, checks, proof turns and
   * examples. Null when the configured model has no price listed.
   */
  todayUsd: number | null
  estimate: {
    perSentenceUsd: number
    /** Each line is an estimate the owner confirms against the AWS pricing pages. */
    lines: Array<{ label: string; usd: number }>
    /** The model id the server is configured with (TRANSLATE_MODEL_ID). */
    modelId: string
    /** False when no price is listed for that model, so the total leaves it out. */
    modelPriced: boolean
    priceDate: string
  }
}

export type CheckVerdict = 'correct' | 'close' | 'off'

/** What the meaning check returns for one spoken attempt. */
export interface CheckResult {
  /** The attempt translated back into English. */
  back_translation: string
  verdict: CheckVerdict
  /** One short tip, in English. */
  note: string
}
