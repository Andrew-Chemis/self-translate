import { describe, expect, it } from 'vitest'
import { canTranslate, isRepeat } from '../src/lib/translateGate.ts'

const last = { text: 'Good morning.', lang: 'ja' }

describe('translate gate', () => {
  it('is enabled for new text before anything was translated', () => {
    expect(canTranslate('Good morning.', 'ja', null, false)).toBe(true)
  })

  it('is disabled for empty or blank text and while busy', () => {
    expect(canTranslate('   ', 'ja', null, false)).toBe(false)
    expect(canTranslate('Hi', 'ja', null, true)).toBe(false)
  })

  it('is disabled for the same text, ignoring surrounding whitespace', () => {
    expect(canTranslate('Good morning.', 'ja', last, false)).toBe(false)
    expect(canTranslate('  Good morning.\n', 'ja', last, false)).toBe(false)
    expect(isRepeat(' Good morning. ', 'ja', last)).toBe(true)
  })

  it('is enabled once the text differs, and disabled again when edited back', () => {
    expect(canTranslate('Good morning!', 'ja', last, false)).toBe(true)
    expect(canTranslate('Good morning.', 'ja', last, false)).toBe(false)
  })

  it('allows the same text in another language', () => {
    expect(canTranslate('Good morning.', 'es', last, false)).toBe(true)
  })
})
