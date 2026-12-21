import { describe, expect, it } from 'vitest'
import { PcmChunker, PcmDownsampler, floatTo16BitPcm } from '../src/lib/pcm.ts'

const downsample = (input: Float32Array, inputRate: number) =>
  new PcmDownsampler(inputRate).process(input)

describe('downsample', () => {
  it('yields one output sample per three input samples for 48 kHz to 16 kHz', () => {
    const out = downsample(new Float32Array(4800).fill(0.5), 48000)
    expect(out.length).toBe(1600)
    expect(out.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true)
  })

  it('averages the samples each output covers', () => {
    const out = downsample(Float32Array.from([0, 0.3, 0.6, 0.9, 0.9, 0.9]), 48000)
    expect(Array.from(out).map((v) => Number(v.toFixed(3)))).toEqual([0.3, 0.9])
  })

  it('gives the same result whether the input arrives whole or in odd-sized chunks', () => {
    const input = Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 20))
    const whole = downsample(input, 44100)
    const d = new PcmDownsampler(44100)
    const parts: number[] = []
    for (let i = 0; i < input.length; i += 128 + (i % 7)) {
      parts.push(...d.process(input.slice(i, i + 128 + (i % 7))))
    }
    expect(parts.length).toBe(whole.length)
    parts.forEach((v, i) => expect(v).toBeCloseTo(whole[i] ?? NaN, 5))
  })

  it('passes 16 kHz input through unchanged', () => {
    const input = Float32Array.from([0.1, -0.2, 0.3])
    expect(Array.from(downsample(input, 16000))).toEqual(Array.from(input))
  })

  it('rejects non-positive rates', () => {
    expect(() => new PcmDownsampler(0)).toThrow()
  })
})

describe('floatTo16BitPcm', () => {
  it('writes little-endian signed 16-bit samples and clamps', () => {
    const bytes = floatTo16BitPcm(Float32Array.from([0, 1, -1, 2, -2, 0.5]))
    const view = new DataView(bytes.buffer)
    expect(bytes.length).toBe(12)
    expect(view.getInt16(0, true)).toBe(0)
    expect(view.getInt16(2, true)).toBe(32767)
    expect(view.getInt16(4, true)).toBe(-32768)
    expect(view.getInt16(6, true)).toBe(32767)
    expect(view.getInt16(8, true)).toBe(-32768)
    expect(view.getInt16(10, true)).toBe(16384)
  })
})

describe('PcmChunker', () => {
  it('releases fixed-size chunks and keeps the remainder for flush', () => {
    const c = new PcmChunker(10)
    expect(c.push(new Uint8Array(4))).toEqual([])
    const out = c.push(new Uint8Array(17))
    expect(out.map((o) => o.length)).toEqual([10, 10])
    expect(c.flush()?.length).toBe(1)
    expect(c.flush()).toBeNull()
  })
})
