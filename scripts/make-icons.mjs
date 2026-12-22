// Writes solid-colour PNG icons with a white disc and a microphone mark; no dependencies.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function png(size) {
  const bg = [0x37, 0x30, 0xb8]
  const fg = [0xff, 0xff, 0xff]
  const raw = Buffer.alloc((size * 3 + 1) * size)
  const c = size / 2
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const dx = (x - c) / size
      const dy = (y - c) / size
      const disc = dx * dx + dy * dy < 0.29 * 0.29
      const mic = Math.abs(dx) < 0.058 && dy > -0.14 && dy < 0.08
      const cap = dx * dx + (dy + 0.14) * (dy + 0.14) < 0.058 * 0.058
      const cap2 = dx * dx + (dy - 0.08) * (dy - 0.08) < 0.058 * 0.058
      const stand = Math.abs(dx) < 0.016 && dy > 0.12 && dy < 0.2
      const color = disc && !(mic || cap || cap2 || stand) ? fg : bg
      const o = y * (size * 3 + 1) + 1 + x * 3
      raw[o] = color[0]
      raw[o + 1] = color[1]
      raw[o + 2] = color[2]
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

writeFileSync('public/icon-192.png', png(192))
writeFileSync('public/icon-512.png', png(512))
writeFileSync('public/apple-touch-icon.png', png(180))
