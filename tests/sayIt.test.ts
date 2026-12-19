import { describe, expect, it } from 'vitest'
import { gradeAttempt } from '../src/lib/sayIt.ts'

const target = {
  natural: 'El baño está allí',
  gloss: [],
}

describe('gradeAttempt', () => {
  it('is correct on a full word match even if the meaning check failed', () => {
    const out = gradeAttempt('es', target, ' el bano esta alli ', null)
    expect(out.match.percent).toBe(100)
    expect(out.grade).toBe('correct')
    expect(out.heard).toBe('el bano esta alli')
  })

  it('accepts a different phrasing when the meaning check says correct', () => {
    const out = gradeAttempt('es', target, 'dónde', {
      back_translation: 'Where',
      verdict: 'correct',
      note: '',
    })
    expect(out.match.percent).toBeLessThan(85)
    expect(out.grade).toBe('correct')
  })

  it('is close or try again from the verdict when the words differ', () => {
    const close = { back_translation: 'x', verdict: 'close' as const, note: '' }
    const off = { back_translation: 'x', verdict: 'off' as const, note: '' }
    expect(gradeAttempt('es', target, 'gato', close).grade).toBe('close')
    expect(gradeAttempt('es', target, 'gato', off).grade).toBe('try-again')
  })

  it('never grades pieces handed over by a word bank better than close', () => {
    const out = gradeAttempt('es', target, 'el bano esta alli', null, 'bank')
    expect(out.match.percent).toBe(100)
    expect(out.grade).toBe('close')
  })
})
