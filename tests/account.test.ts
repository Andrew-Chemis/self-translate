import { describe, expect, it } from 'vitest'
import { authErrorMessage, isResetLink, resetRedirectUrl } from '../src/lib/account.ts'
import { NO_SPEECH_MESSAGE, transcriptOutcome } from '../src/lib/phrases.ts'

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

  it("never shows the backend's or the browser's own message", () => {
    expect(authErrorMessage({ status: 0, message: 'Failed to fetch' }, 'x')).toMatch(/connection/)
    expect(authErrorMessage({ status: 503, code: 'DATABASE_UNAVAILABLE' }, 'x')).toMatch(/minute/)
    expect(authErrorMessage({ code: 'NEW_CODE', message: 'internal detail' }, 'x')).toBe('x')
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
