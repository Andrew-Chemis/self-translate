import { describe, expect, it } from 'vitest'
import { FrameQueue } from '../src/lib/frameQueue.ts'

describe('FrameQueue', () => {
  it('holds frames until opened, then delivers them oldest first, then live frames', () => {
    const queue = new FrameQueue<number>()
    const out: number[] = []
    queue.push(1)
    queue.push(2)
    expect(queue.waiting).toBe(2)
    queue.open((f) => out.push(f))
    queue.push(3)
    expect(out).toEqual([1, 2, 3])
    expect(queue.waiting).toBe(0)
  })

  it('keeps frame order when a frame is pushed from inside the flush', () => {
    const queue = new FrameQueue<number>()
    const out: number[] = []
    queue.push(1)
    queue.open((f) => {
      out.push(f)
    })
    queue.push(2)
    expect(out).toEqual([1, 2])
  })
})
