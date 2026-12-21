import { describe, expect, it, vi } from 'vitest'
import {
  authErrorMessage,
  isResetLink,
  postDeleteUser,
  resetRedirectUrl,
} from '../src/lib/account.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../src/lib/phrases.ts'

const base = { baseUrl: 'https://backend.example/', token: 't0k', origin: 'https://app.example' }

describe('postDeleteUser', () => {
  it('POSTs /auth/delete-user with the bearer token and the app origin', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }))
    await postDeleteUser({ ...base, fetchFn: fetchFn as unknown as typeof fetch })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://backend.example/auth/delete-user')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer t0k')
    expect(JSON.parse(init.body as string)).toEqual({ callbackURL: 'https://app.example' })
  })

  it.each([
    [429, {}, /Too many/],
    [403, { code: 'SESSION_NOT_FRESH' }, /sign in again/],
    [500, {}, /error 500/],
  ])('maps status %i to a readable message', async (status, body, message) => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(body), { status }))
    await expect(
      postDeleteUser({ ...base, fetchFn: fetchFn as unknown as typeof fetch }),
    ).rejects.toThrow(message)
  })

  it('reports an unreachable server', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('network')
    })
    await expect(
      postDeleteUser({ ...base, fetchFn: fetchFn as unknown as typeof fetch }),
    ).rejects.toThrow(/Could not reach/)
  })
})

describe('password reset helpers', () => {
  it('lands on the home address, which the app recognizes with the token added', () => {
    const url = new URL(resetRedirectUrl('https://app.example'))
    expect(url.pathname).toBe('/')
    url.searchParams.set('token', 'abc')
    expect(isResetLink(url.search)).toBe(true)
    expect(isResetLink('?lang=es')).toBe(false)
    expect(isResetLink('')).toBe(false)
  })

  it('translates documented auth error codes', () => {
    expect(authErrorMessage({ code: 'INVALID_EMAIL_OR_PASSWORD' }, 'x')).toBe(
      'Wrong email or password.',
    )
    expect(authErrorMessage({ code: 'over_request_rate_limit', retryAfter: 30 }, 'x')).toContain(
      '30 seconds',
    )
    expect(authErrorMessage({}, 'fallback')).toBe('fallback')
  })
})

describe('transcriptOutcome', () => {
  it('hands the transcript back for editing, trimmed, without an error', () => {
    expect(transcriptOutcome('  where is the station ')).toEqual({
      text: 'where is the station',
      error: '',
    })
  })

  it('explains an empty transcript', () => {
    expect(transcriptOutcome('   ')).toEqual({ text: '', error: NO_SPEECH_MESSAGE })
  })
})
