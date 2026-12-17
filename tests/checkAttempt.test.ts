import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { streamPcm } from '../src/lib/checkAttempt.ts'

class FakeSocket {
  sent: Uint8Array[] = []
  closed = false
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  send(data: Uint8Array) {
    this.sent.push(data)
  }
  close() {
    this.closed = true
  }
}

describe('streamPcm', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends 100 ms chunks, then an end event, and resolves when the service closes', async () => {
    const socket = new FakeSocket()
    // 0.25 s of audio: two full chunks and one partial.
    const done = streamPcm(socket as unknown as WebSocket, new Float32Array(4000), {
      intervalMs: 10,
      endWaitMs: 1000,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(socket.sent).toHaveLength(4)
    socket.onclose?.()
    await expect(done).resolves.toBe('')
    expect(socket.closed).toBe(true)
  })

  it('gives up waiting for the service after the end wait', async () => {
    const socket = new FakeSocket()
    const done = streamPcm(socket as unknown as WebSocket, new Float32Array(1600), {
      intervalMs: 10,
      endWaitMs: 500,
    })
    await vi.advanceTimersByTimeAsync(600)
    await expect(done).resolves.toBe('')
  })

  it('rejects when the socket errors', async () => {
    const socket = new FakeSocket()
    const done = streamPcm(socket as unknown as WebSocket, new Float32Array(1600), {
      intervalMs: 10,
    })
    const caught = done.catch((e: Error) => e)
    socket.onerror?.()
    expect(((await caught) as Error).message).toMatch(/connection/)
  })
})
