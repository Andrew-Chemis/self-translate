import { describe, expect, it } from 'vitest'
import { escapeUri, presignTranscribeUrl } from '../server/services/transcribeUrl.ts'

const credentials = {
  accessKeyId: 'TESTACCESSKEYID0000',
  secretAccessKey: ['example', 'secret+key', 'EXAMPLEEXAMPLEEXAMPLE000000000'].join('/'),
  sessionToken: 'example/session+token==',
}

describe('presignTranscribeUrl', async () => {
  const raw = await presignTranscribeUrl({
    region: 'us-west-2',
    credentials,
    expiresInSeconds: 120,
    now: new Date('2026-12-16T10:00:00Z'),
  })
  const url = new URL(raw)

  it('targets the regional streaming websocket endpoint on 8443', () => {
    expect(url.protocol).toBe('wss:')
    expect(url.hostname).toBe('transcribestreaming.us-west-2.amazonaws.com')
    expect(url.port).toBe('8443')
    expect(url.pathname).toBe('/stream-transcription-websocket')
  })

  it('carries the audio parameters', () => {
    expect(url.searchParams.get('language-code')).toBe('en-US')
    expect(url.searchParams.get('media-encoding')).toBe('pcm')
    expect(url.searchParams.get('sample-rate')).toBe('16000')
  })

  it('carries the SigV4 query parameters', () => {
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256')
    expect(url.searchParams.get('X-Amz-Credential')).toBe(
      'TESTACCESSKEYID0000/20261216/us-west-2/transcribe/aws4_request',
    )
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261216T100000Z')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('120')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
    expect(url.searchParams.get('X-Amz-Security-Token')).toBe('example/session+token==')
  })

  it('encodes the query per RFC 3986 and never leaks the secret key or an account id', () => {
    expect(raw).not.toContain(credentials.secretAccessKey)
    expect(raw).not.toMatch(/\b\d{12}\b/)
    expect(raw).toContain('X-Amz-Security-Token=example%2Fsession%2Btoken%3D%3D')
    expect(raw).not.toContain('+')
  })

  it('signs the same inputs to the same URL', async () => {
    const again = await presignTranscribeUrl({
      region: 'us-west-2',
      credentials,
      expiresInSeconds: 120,
      now: new Date('2026-12-16T10:00:00Z'),
    })
    expect(again).toBe(raw)
  })
})

describe('escapeUri', () => {
  it('escapes the characters encodeURIComponent leaves alone', () => {
    expect(escapeUri("a!b'c(d)e*f")).toBe('a%21b%27c%28d%29e%2Af')
  })
})

describe('presignTranscribeUrl language', () => {
  it.each(['ja-JP', 'es-US', 'it-IT'])('signs the %s language code', async (languageCode) => {
    const raw = await presignTranscribeUrl({
      region: 'us-west-2',
      credentials,
      expiresInSeconds: 60,
      languageCode,
      now: new Date('2026-12-16T10:00:00Z'),
    })
    expect(new URL(raw).searchParams.get('language-code')).toBe(languageCode)
  })
})
