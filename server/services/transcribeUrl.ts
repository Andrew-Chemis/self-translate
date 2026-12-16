import { Sha256 } from '@aws-crypto/sha256-js'
import { HttpRequest } from '@smithy/protocol-http'
import { SignatureV4 } from '@smithy/signature-v4'
import type { AwsCredentialIdentity, Provider } from '@smithy/types'

export interface PresignOptions {
  region: string
  credentials: AwsCredentialIdentity | Provider<AwsCredentialIdentity>
  expiresInSeconds: number
  now?: Date
}

const TRANSCRIBE_PORT = 8443
const TRANSCRIBE_PATH = '/stream-transcription-websocket'

export const TRANSCRIBE_QUERY = {
  'language-code': 'en-US',
  'media-encoding': 'pcm',
  'sample-rate': '16000',
} as const

/** RFC 3986 percent-encoding, as SigV4 canonical query strings require. */
export function escapeUri(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

export async function presignTranscribeUrl(opts: PresignOptions): Promise<string> {
  const hostname = `transcribestreaming.${opts.region}.amazonaws.com`
  const signer = new SignatureV4({
    service: 'transcribe',
    region: opts.region,
    credentials: opts.credentials,
    sha256: Sha256,
  })
  const request = new HttpRequest({
    protocol: 'wss:',
    hostname,
    port: TRANSCRIBE_PORT,
    method: 'GET',
    path: TRANSCRIBE_PATH,
    headers: { host: `${hostname}:${TRANSCRIBE_PORT}` },
    query: { ...TRANSCRIBE_QUERY },
  })
  const signed = await signer.presign(request, {
    expiresIn: opts.expiresInSeconds,
    signingDate: opts.now,
  })
  const query = Object.entries(signed.query ?? {})
    .map(([k, v]) => `${escapeUri(k)}=${escapeUri(String(v))}`)
    .toSorted()
    .join('&')
  return `wss://${hostname}:${TRANSCRIBE_PORT}${TRANSCRIBE_PATH}?${query}`
}
