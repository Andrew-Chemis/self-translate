export const TRANSCRIBE_HOST_SUFFIX = '.amazonaws.com'

/** Refuse to stream the microphone anywhere except a Transcribe streaming endpoint. */
export function isTranscribeUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'wss:' &&
      u.hostname.startsWith('transcribestreaming.') &&
      u.hostname.endsWith(TRANSCRIBE_HOST_SUFFIX)
    )
  } catch {
    return false
  }
}
