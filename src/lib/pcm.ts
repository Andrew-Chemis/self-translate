export const TARGET_SAMPLE_RATE = 16000

/**
 * Streaming box-filter downsampler: each output sample is the mean of the
 * input samples it covers, which keeps aliasing low enough for speech
 * recognition without a real low-pass filter.
 */
export class PcmDownsampler {
  private readonly inputRate: number
  private readonly outputRate: number
  private tail = new Float32Array(0)
  /** Output samples emitted so far; window edges come from integer math so chunking cannot change them. */
  private emitted = 0
  /** Absolute input index of tail[0]. */
  private base = 0

  constructor(inputRate: number, outputRate: number = TARGET_SAMPLE_RATE) {
    if (inputRate <= 0 || outputRate <= 0) throw new Error('sample rates must be positive')
    this.inputRate = Math.round(inputRate)
    this.outputRate = Math.round(outputRate)
  }

  process(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.tail.length + input.length)
    buf.set(this.tail, 0)
    buf.set(input, this.tail.length)

    const out: number[] = []
    for (;;) {
      const start = Math.floor((this.emitted * this.inputRate) / this.outputRate) - this.base
      let end = Math.floor(((this.emitted + 1) * this.inputRate) / this.outputRate) - this.base
      if (end <= start) end = start + 1
      if (end > buf.length) break
      let sum = 0
      for (let i = start; i < end; i++) sum += buf[i] ?? 0
      out.push(sum / (end - start))
      this.emitted += 1
    }
    const nextStart = Math.floor((this.emitted * this.inputRate) / this.outputRate) - this.base
    const consumed = Math.min(Math.max(nextStart, 0), buf.length)
    this.tail = buf.slice(consumed)
    this.base += consumed
    return Float32Array.from(out)
  }
}

export function downsample(
  input: Float32Array,
  inputRate: number,
  outputRate = TARGET_SAMPLE_RATE,
) {
  return new PcmDownsampler(inputRate, outputRate).process(input)
}

/** Float samples in [-1, 1] to little-endian signed 16-bit PCM. */
export function floatTo16BitPcm(input: Float32Array): Uint8Array {
  const view = new DataView(new ArrayBuffer(input.length * 2))
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0))
    view.setInt16(i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true)
  }
  return new Uint8Array(view.buffer)
}

/** Collects PCM bytes and releases them in fixed-size chunks (default 100 ms at 16 kHz). */
export class PcmChunker {
  private pending: Uint8Array[] = []
  private size = 0

  private readonly chunkBytes: number

  constructor(chunkBytes = 3200) {
    this.chunkBytes = chunkBytes
  }

  push(bytes: Uint8Array): Uint8Array[] {
    this.pending.push(bytes)
    this.size += bytes.length
    const out: Uint8Array[] = []
    if (this.size < this.chunkBytes) return out
    const all = new Uint8Array(this.size)
    let offset = 0
    for (const p of this.pending) {
      all.set(p, offset)
      offset += p.length
    }
    let start = 0
    while (this.size - start >= this.chunkBytes) {
      out.push(all.slice(start, start + this.chunkBytes))
      start += this.chunkBytes
    }
    const rest = all.slice(start)
    this.pending = rest.length ? [rest] : []
    this.size = rest.length
    return out
  }

  flush(): Uint8Array | null {
    if (this.size === 0) return null
    const all = new Uint8Array(this.size)
    let offset = 0
    for (const p of this.pending) {
      all.set(p, offset)
      offset += p.length
    }
    this.pending = []
    this.size = 0
    return all
  }
}
