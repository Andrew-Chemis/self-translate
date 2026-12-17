const V1_L3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const V2_L3_KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
}

function id3Size(b: Uint8Array): number {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0
  return (
    10 +
    (((b[6] as number) << 21) |
      ((b[7] as number) << 14) |
      ((b[8] as number) << 7) |
      (b[9] as number))
  )
}

/** Length of an MPEG Layer III stream by walking its frame headers; null when it is not one. */
export function mp3DurationMs(bytes: Uint8Array): number | null {
  let pos = id3Size(bytes)
  let samples = 0
  let rate = 0
  let frames = 0
  while (pos + 4 <= bytes.length) {
    const h =
      ((bytes[pos] as number) << 24) |
      ((bytes[pos + 1] as number) << 16) |
      ((bytes[pos + 2] as number) << 8) |
      (bytes[pos + 3] as number)
    const version = (h >>> 19) & 3
    const layer = (h >>> 17) & 3
    const bitrateIdx = (h >>> 12) & 15
    const rateIdx = (h >>> 10) & 3
    const rates = RATES[version]
    const valid =
      h >>> 21 === 0x7ff &&
      version !== 1 &&
      layer === 1 &&
      bitrateIdx > 0 &&
      bitrateIdx < 15 &&
      rateIdx < 3 &&
      rates
    if (!valid) {
      if (frames === 0) {
        pos += 1
        if (pos > 4096) return null
        continue
      }
      break
    }
    const sampleRate = (rates as number[])[rateIdx] as number
    const v1 = version === 3
    const kbps = (v1 ? V1_L3_KBPS : V2_L3_KBPS)[bitrateIdx] as number
    const length = Math.floor(((v1 ? 144 : 72) * kbps * 1000) / sampleRate) + ((h >>> 9) & 1)
    samples += v1 ? 1152 : 576
    rate = sampleRate
    frames += 1
    pos += length
  }
  return frames === 0 ? null : Math.round((samples / rate) * 1000)
}
