import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FrameQueue } from '../src/lib/frameQueue.ts'

describe('FrameQueue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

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

  it('paces a long backlog and keeps order with frames that arrive meanwhile', () => {
    const queue = new FrameQueue<number>()
    const out: number[] = []
    for (let i = 0; i < 10; i++) queue.push(i)
    queue.open((f) => out.push(f))
    expect(out).toEqual([0, 1, 2, 3])
    queue.push(10)
    expect(out).toHaveLength(4)
    vi.advanceTimersByTime(100)
    expect(out).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    vi.advanceTimersByTime(100)
    expect(out).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    queue.push(11)
    expect(out.at(-1)).toBe(11)
  })

  it('sends nothing more after close', () => {
    const queue = new FrameQueue<number>()
    const out: number[] = []
    for (let i = 0; i < 10; i++) queue.push(i)
    queue.open((f) => out.push(f))
    queue.close()
    vi.advanceTimersByTime(1000)
    expect(out).toHaveLength(4)
  })
})
