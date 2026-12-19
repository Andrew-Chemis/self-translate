import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Canceller, buildUpSteps, runBuildUp } from '../src/lib/buildup.ts'
import { rowTimings, rowTranslation } from '../src/lib/phrases.ts'
import type { PhraseRow } from '../shared/types.ts'

const chunks = [
  { startMs: 0, endMs: 400 },
  { startMs: 500, endMs: 900 },
  { startMs: 1000, endMs: 1600 },
]

describe('buildUpSteps', () => {
  it('chains from the last chunk back to the whole sentence', () => {
    const steps = buildUpSteps(chunks)
    expect(steps.map((s) => [s.from, s.to])).toEqual([
      [2, 2],
      [1, 2],
      [0, 2],
    ])
    expect(steps.map((s) => s.span)).toEqual([
      { startMs: 1000, endMs: 1600 },
      { startMs: 500, endMs: 1600 },
      { startMs: 0, endMs: 1600 },
    ])
  })

  it('stops at the first chunk the learner missed', () => {
    expect(buildUpSteps(chunks, 1, 1).map((s) => [s.from, s.to])).toEqual([
      [2, 2],
      [1, 2],
    ])
  })

  it('pauses 1.5 times the span plus 600 ms', () => {
    expect(buildUpSteps(chunks).map((s) => s.pauseMs)).toEqual([1500, 2250, 3000])
  })

  it('has no steps without chunks', () => {
    expect(buildUpSteps([])).toEqual([])
  })
})

describe('runBuildUp', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('plays each step, pauses to repeat, and ends after the full sentence', async () => {
    const log: string[] = []
    const result = runBuildUp({
      steps: buildUpSteps(chunks),
      play: async (span) => {
        log.push(`play ${span.startMs}`)
        return 'done'
      },
      cancel: new Canceller(),
      onStep: (s) => log.push(s ? `${s.step}:${s.phase}` : 'null:null'),
    })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await result).toBe('done')
    expect(log).toEqual([
      '0:listen',
      'play 1000',
      '0:repeat',
      '1:listen',
      'play 500',
      '1:repeat',
      '2:listen',
      'play 0',
      '2:repeat',
      'null:null',
    ])
  })

  it('stops during the repeat pause when cancelled', async () => {
    const cancel = new Canceller()
    const play = vi.fn(async () => 'done' as const)
    const result = runBuildUp({ steps: buildUpSteps(chunks), play, cancel, onStep: () => {} })
    await vi.advanceTimersByTimeAsync(500)
    cancel.cancel()
    expect(await result).toBe('stopped')
    expect(play).toHaveBeenCalledOnce()
  })

  it('stops when playback is stopped or replaced', async () => {
    const result = runBuildUp({
      steps: buildUpSteps(chunks),
      play: async () => 'stopped',
      cancel: new Canceller(),
      onStep: () => {},
    })
    expect(await result).toBe('stopped')
  })
})

describe('rows from History', () => {
  const row = {
    gloss: [
      { word: 'a', reading: '', romaji: '', meaning: 'a' },
      { word: 'b', reading: '', romaji: '', meaning: 'b' },
    ],
    natural_text: 'ab',
    literal_text: 'a b',
    timings: null,
  } as unknown as PhraseRow

  it('gives rows saved without chunks one chunk per word', () => {
    expect(rowTranslation(row).gloss.map((g) => g.chunk)).toEqual([0, 1])
  })

  it('drops timings that do not match the gloss', () => {
    const t = { words: [{ startMs: 0, endMs: 1 }], chunks: [], estimated: false }
    expect(rowTimings({ ...row, timings: t })).toBeNull()
    expect(rowTimings(row)).toBeNull()
  })
})

describe('speed in build up', () => {
  it('stretches the repeat pause by the rate', () => {
    expect(buildUpSteps(chunks, 0.5).map((s) => s.pauseMs)).toEqual([3000, 4500, 6000])
  })

  it('repeats a step on request and moves on when told to continue', async () => {
    vi.useFakeTimers()
    const cancel = new Canceller()
    const log: string[] = []
    const result = runBuildUp({
      steps: buildUpSteps(chunks),
      play: async (span) => {
        log.push(`play ${span.startMs}`)
        return 'done'
      },
      cancel,
      onStep: (s) => s?.phase === 'repeat' && log.push(`repeat ${s.step}`),
      manual: () => true,
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(log).toEqual(['play 1000', 'repeat 0'])
    cancel.again()
    await vi.advanceTimersByTimeAsync(0)
    cancel.proceed()
    await vi.advanceTimersByTimeAsync(0)
    cancel.proceed()
    await vi.advanceTimersByTimeAsync(0)
    cancel.proceed()
    expect(await result).toBe('done')
    expect(log).toEqual([
      'play 1000',
      'repeat 0',
      'play 1000',
      'repeat 0',
      'play 500',
      'repeat 1',
      'play 0',
      'repeat 2',
    ])
    vi.useRealTimers()
  })
})
