import { describe, expect, it } from 'vitest'
import { SLOW_RATE, base64ToBlobUrl } from '../src/lib/audio.ts'

describe('audio helpers', () => {
  it('slow playback is a rate change, not a second synthesis', () => {
    expect(SLOW_RATE).toBe(0.7)
  })

  it('turns base64 into an audio/mpeg blob URL with the same bytes', async () => {
    const bytes = Uint8Array.from([0xff, 0xfb, 0x90, 0x00, 0x01])
    const url = base64ToBlobUrl(Buffer.from(bytes).toString('base64'))
    expect(url).toMatch(/^blob:/)
    const blob = await (await fetch(url)).blob()
    expect(blob.type).toBe('audio/mpeg')
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    URL.revokeObjectURL(url)
  })
})
