import type { LangCode } from '../../shared/languages.ts'
import type { ProofTurnInput, ProofTurnResult } from '../../shared/proof.ts'
import type {
  ApiErrorBody,
  ApiErrorCode,
  CheckResult,
  CostsSummary,
  Meaning,
  PhraseResult,
  UsageSummary,
} from '../../shared/types.ts'
import { backend } from './backend.ts'

export class ApiRequestError extends Error {
  readonly code: ApiErrorCode | 'network'
  readonly status: number

  constructor(code: ApiRequestError['code'], status: number, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.code = code
    this.status = status
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  /** Skips the sign-in token, for calls that never need one. */
  anonymous?: boolean
  /** Stops waiting sooner than `REQUEST_TIMEOUT_MS`. */
  timeoutMs?: number
}

async function authHeaders(anonymous: boolean): Promise<Record<string, string>> {
  if (anonymous) return {}
  // The client keeps the 15-minute token in memory and renews it, so most calls need no request.
  const { data } = await backend().auth.getSession()
  const token = data.session?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** Above the server's own 60 s limit, so a slow answer still arrives and a lost one stops waiting. */
const REQUEST_TIMEOUT_MS = 65_000

async function request<T>(
  path: string,
  { method = 'GET', body, anonymous = false, timeoutMs = REQUEST_TIMEOUT_MS }: RequestOptions = {},
): Promise<T> {
  let res: Response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = await authHeaders(anonymous)
    if (method === 'POST') headers['content-type'] = 'application/json'
    res = await fetch(path, {
      method,
      headers,
      signal: controller.signal,
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new ApiRequestError(
      'network',
      0,
      controller.signal.aborted
        ? 'The server took too long to answer. Please try again.'
        : 'Could not reach the server. Check your connection.',
    )
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    const parsed = (await res.json().catch(() => null)) as ApiErrorBody | null
    throw new ApiRequestError(
      parsed?.error.code ?? 'internal',
      res.status,
      parsed?.error.message ?? `The server answered ${res.status}.`,
    )
  }
  return (await res.json()) as T
}

export function createPhrase(
  english: string,
  targetLang: LangCode,
  opts: { anonymous: boolean },
): Promise<PhraseResult> {
  return request<PhraseResult>('/api/phrases', {
    method: 'POST',
    body: { english, targetLang },
    anonymous: opts.anonymous,
  })
}

/** What something said in the target language means; no audio is made. */
export function getMeaning(
  heard: string,
  targetLang: LangCode,
  opts: { anonymous: boolean },
): Promise<Meaning> {
  return request<Meaning>('/api/phrases', {
    method: 'POST',
    body: { heard, targetLang },
    anonymous: opts.anonymous,
  })
}

/** A recording waits no longer than this for its address, so a slow start fails while the learner is still looking. */
const TRANSCRIBE_URL_TIMEOUT_MS = 8000

/** `language` is a Transcribe code: en-US (the default) or a target language's. */
export async function getTranscribeUrl(opts: {
  anonymous: boolean
  language?: string | undefined
  /** The transcript will be translated, so the server first checks that a sentence is left. */
  forSentence?: boolean | undefined
}): Promise<string> {
  const { url } = await request<{ url: string }>('/api/transcribe-url', {
    method: 'POST',
    body: { language: opts.language, sentence: opts.forSentence },
    anonymous: opts.anonymous,
    timeoutMs: TRANSCRIBE_URL_TIMEOUT_MS,
  })
  return url
}

interface ExamplePreviews {
  previews: Record<string, string>
  /** Japanese only: the same sentence in kana and in romaji. */
  readings: Record<string, { kana: string; romaji: string }>
}

/** The target text of examples the server already holds, by id; an unknown id is left out. */
export function getExamplePreviews(
  ids: readonly string[],
  targetLang: LangCode,
): Promise<ExamplePreviews> {
  return request<ExamplePreviews>('/api/example-previews', {
    method: 'POST',
    body: { ids, targetLang },
    anonymous: true,
  })
}

export function getExample(phraseId: string, targetLang: LangCode): Promise<PhraseResult> {
  return request<PhraseResult>('/api/examples', {
    method: 'POST',
    body: { phraseId, targetLang },
    anonymous: true,
  })
}

export function getUsage(): Promise<UsageSummary> {
  return request<UsageSummary>('/api/usage')
}

/**
 * Deletes the account and everything saved in it, at once. Without a password, the server accepts
 * only a sign-in from the last few minutes.
 */
export function deleteAccount(password?: string): Promise<{ deleted: true }> {
  return request<{ deleted: true }>('/api/account/delete', { method: 'POST', body: { password } })
}

export function getCosts(): Promise<CostsSummary> {
  return request<CostsSummary>('/api/costs', { anonymous: true })
}

/** Makes the audio for a translation that has none yet, or whose speech failed. */
export function retryAudio(
  result: Pick<PhraseResult, 'english' | 'natural' | 'literal' | 'gloss' | 'target_lang'>,
  opts: { anonymous: boolean },
): Promise<PhraseResult> {
  return request<PhraseResult>('/api/speech', {
    method: 'POST',
    body: {
      english: result.english,
      natural: result.natural,
      literal: result.literal,
      gloss: result.gloss,
      targetLang: result.target_lang,
    },
    anonymous: opts.anonymous,
  })
}

/** The meaning check for Say it: the English prompt against what the speech engine heard. */
export function checkMeaning(
  english: string,
  transcript: string,
  lang: LangCode,
  opts: { anonymous: boolean },
): Promise<CheckResult> {
  return request<CheckResult>('/api/check', {
    method: 'POST',
    body: { english, transcript, lang },
    anonymous: opts.anonymous,
  })
}

/** One turn of the weekly proof: the partner's next line, its audio, and which words were used. */
export function proofTurn(
  input: ProofTurnInput,
  opts: { anonymous: boolean },
): Promise<ProofTurnResult> {
  return request<ProofTurnResult>('/api/proof/turn', {
    method: 'POST',
    body: input,
    anonymous: opts.anonymous,
  })
}
