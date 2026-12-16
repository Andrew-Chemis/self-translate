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

/** Provider SDK errors carry a status and a body; log both, not only the message. */
export function describeProviderError(err: unknown): Record<string, unknown> {
  if (typeof err !== 'object' || err === null) return { error: String(err) }
  const e = err as Record<string, unknown>
  const meta = e.$metadata as { httpStatusCode?: number; requestId?: string } | undefined
  return {
    name: e.name,
    message: e.message,
    status: e.status ?? meta?.httpStatusCode,
    requestId: meta?.requestId ?? e.requestID ?? e.request_id,
    body: e.error ?? e.body ?? e.responseBody,
  }
}

export function logProviderError(scope: string, err: unknown): void {
  console.error(`[${scope}]`, JSON.stringify(describeProviderError(err)))
}
