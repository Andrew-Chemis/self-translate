import type { ApiErrorCode } from '../shared/types.ts'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: 400 | 401 | 422 | 429 | 500 | 502 | 503

  constructor(code: ApiErrorCode, status: ApiError['status'], message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

/**
 * Status, error code and request id only. Provider messages and bodies can echo the
 * user's sentence, so they are never logged.
 */
export function describeProviderError(err: unknown): Record<string, unknown> {
  if (typeof err !== 'object' || err === null) return { name: 'non-object error' }
  const e = err as Record<string, unknown>
  const meta = e.$metadata as { httpStatusCode?: number; requestId?: string } | undefined
  const body = (e.error ?? {}) as { type?: unknown; error?: { type?: unknown } }
  const code = [e.code, body.error?.type, body.type].find((v) => typeof v === 'string')
  return {
    name: e.name,
    code,
    status: e.status ?? meta?.httpStatusCode,
    requestId: meta?.requestId ?? e.requestID ?? e.request_id,
  }
}

export function logProviderError(scope: string, err: unknown): void {
  console.error(`[${scope}]`, JSON.stringify(describeProviderError(err)))
}
