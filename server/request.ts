import type { Context } from 'hono'
import { ApiError } from './errors.ts'
import { isLangCode, type LangCode } from '../shared/languages.ts'

/** The JSON body as a record; anything unreadable or not an object is `{}`. */
export async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null)
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
}

/** A string field, trimmed; empty when missing or not a string. */
export function str(body: Record<string, unknown>, key: string): string {
  const v = body[key]
  return typeof v === 'string' ? v.trim() : ''
}

export function langFrom(value: unknown): LangCode {
  if (!isLangCode(value)) throw new ApiError('bad_request', 400, 'Unsupported target language.')
  return value
}
