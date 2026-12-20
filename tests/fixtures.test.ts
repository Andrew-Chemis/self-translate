import { describe, expect, it } from 'vitest'
import { SAMPLE_PHRASES } from '../shared/phrases.ts'
import { alignTimings } from '../shared/align.ts'
import { decodeTranscribeMessage } from '../src/lib/eventstream.ts'
import { mp3DurationMs } from '../server/services/mp3.ts'
import { exceptionFrame, silentMp3, transcriptFrame } from './fixtures/frames.ts'
import { AUDIO_MS, LEX, MP3, build, phraseResult } from './fixtures/phrases.ts'

// The screenshot suite's mock layer is built on these, so they are held to the real code's rules.
describe('fixtures', () => {
  it('encodes transcript and exception frames that the real decoder reads', () => {
    expect(decodeTranscribeMessage(transcriptFrame(true, 'hello'))).toEqual({
      kind: 'transcript',
      results: [{ resultId: 'r', isPartial: true, text: 'hello' }],
    })
    expect(decodeTranscribeMessage(exceptionFrame('no audio'))).toMatchObject({
      kind: 'exception',
      message: 'no audio',
    })
  })

  it('makes a silent clip that is as long as the timings assume', () => {
    expect(Math.abs((mp3DurationMs(silentMp3(AUDIO_MS)) ?? 0) - AUDIO_MS)).toBeLessThan(30)
    expect(MP3).toBe(silentMp3(AUDIO_MS).toString('base64'))
  })

  it('has a matching Japanese, Spanish and Italian triple for every beginner sample phrase', () => {
    for (const p of SAMPLE_PHRASES.filter((x) => x.level === 'beginner')) {
      expect(LEX[p.english], p.english).toBeDefined()
    }
  })

  it('builds phrases whose timings cover each gloss word and chunk, in order', () => {
    for (const [english, byLang] of Object.entries(LEX)) {
      for (const lang of ['ja', 'es', 'it'] as const) {
        const r = phraseResult(english, lang)
        expect(r.timings?.words).toHaveLength(r.gloss.length)
        const starts = r.timings?.words.map((w) => w.startMs) ?? []
        expect(starts).toEqual(starts.toSorted((a, b) => a - b))
        expect(r.timings?.chunks).toHaveLength(Math.max(...r.gloss.map((g) => g.chunk)) + 1)
        expect(r.natural).toBe(byLang[lang].natural)
        expect(r.timings?.estimated).toBe(false)
      }
    }
  })

  it('agrees with the server alignment for a phrase with no speech marks', () => {
    const b = build('Nice to meet you.', 'ja')
    const aligned = alignTimings(b.natural, b.gloss, null, AUDIO_MS)
    expect(aligned?.words).toHaveLength(b.timings.words.length)
  })
})
