import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LANG_CODES } from '../shared/languages.ts'
import { DEMOS, LANDING_SAMPLES } from '../src/lib/demo.ts'
import { LEARN_KEY } from '../src/lib/learnKey.ts'
import { STARTED_KEY } from '../src/lib/visitor.ts'
import { findPhrase } from '../shared/phrases.ts'

describe('landing page data', () => {
  it('boot.js, which cannot import, reads the same keys as the app', () => {
    const boot = readFileSync('public/boot.js', 'utf8')
    for (const key of [LEARN_KEY, STARTED_KEY, 'self-translate.lang']) expect(boot).toContain(key)
  })

  it('every language has a recording and pieces that run on without a gap', () => {
    for (const lang of LANG_CODES) {
      expect(readFileSync(`public/demo/${lang}.mp3`).length).toBeGreaterThan(5000)
      const spans = DEMOS[lang].pieces.map((p) => p.span)
      for (const [i, span] of spans.entries()) {
        expect(span.endMs).toBeGreaterThan(span.startMs)
        if (i > 0) expect(span.startMs).toBe(spans[i - 1]?.endMs)
      }
    }
  })

  it('lists samples that exist', () => {
    for (const id of LANDING_SAMPLES) expect(findPhrase(id)).toBeDefined()
  })
})
