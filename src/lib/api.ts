import type { LangCode } from '../../shared/languages.ts'
import type {
  ApiErrorBody,
  ApiErrorCode,
  CheckResult,
  CostsSummary,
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

async function authHeaders(anonymous: boolean): Promise<Record<string, string>> {
  if (anonymous) return {}
  const res = await backend().auth.token()
  const token = res.data?.token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  anonymous: boolean,
): Promise<T> {
  let res: Response
  try {
    const headers = await authHeaders(anonymous)
    res =
      method === 'POST'
        ? await fetch(path, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...headers },
            body: JSON.stringify(body),
          })
        : await fetch(path, { method, headers })
  } catch {
    throw new ApiRequestError('network', 0, 'Could not reach the server. Check your connection.')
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

const post = <T>(path: string, body: unknown, anonymous: boolean) =>
  request<T>('POST', path, body, anonymous)

export function createPhrase(
  english: string,
  targetLang: LangCode,
  opts: { anonymous: boolean },
): Promise<PhraseResult> {
  return post<PhraseResult>('/api/phrases', { english, targetLang }, opts.anonymous)
}

/** `language` is a Transcribe code: en-US (the default) or a target language's. */
export async function getTranscribeUrl(anonymous: boolean, language?: string): Promise<string> {
  const { url } = await post<{ url: string }>(
    '/api/transcribe-url',
    language ? { language } : {},
    anonymous,
  )
  return url
}

export function getExample(phraseId: string, targetLang: LangCode): Promise<PhraseResult> {
  return post<PhraseResult>('/api/examples', { phraseId, targetLang }, true)
}

export function getUsage(): Promise<UsageSummary> {
  return request<UsageSummary>('GET', '/api/usage', undefined, false)
}

export function getCosts(): Promise<CostsSummary> {
  return request<CostsSummary>('GET', '/api/costs', undefined, true)
}

/** Makes the audio again for a translation whose speech failed. */
export function retryAudio(
  result: PhraseResult,
  opts: { anonymous: boolean },
): Promise<PhraseResult> {
  return post<PhraseResult>(
    '/api/speech',
    {
      english: result.english,
      natural: result.natural,
      literal: result.literal,
      gloss: result.gloss,
      targetLang: result.target_lang,
    },
    opts.anonymous,
  )
}

/** The meaning check for Say it: the English prompt against what the speech engine heard. */
export function checkMeaning(
  english: string,
  transcript: string,
  lang: LangCode,
  opts: { anonymous: boolean },
): Promise<CheckResult> {
  return post<CheckResult>('/api/check', { english, transcript, lang }, opts.anonymous)
}
