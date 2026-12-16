import type { LangCode } from '../../shared/languages.ts'
import type { ApiErrorBody, ApiErrorCode, PhraseResult } from '../../shared/types.ts'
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

async function post<T>(path: string, body: unknown, anonymous: boolean): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeaders(anonymous)) },
      body: JSON.stringify(body),
    })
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

export function createPhrase(
  english: string,
  targetLang: LangCode,
  opts: { anonymous: boolean },
): Promise<PhraseResult> {
  return post<PhraseResult>('/api/phrases', { english, targetLang }, opts.anonymous)
}

export async function getTranscribeUrl(anonymous: boolean): Promise<string> {
  const { url } = await post<{ url: string }>('/api/transcribe-url', {}, anonymous)
  return url
}
