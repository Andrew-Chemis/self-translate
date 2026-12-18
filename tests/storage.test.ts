import { describe, expect, it } from 'vitest'
import { isDifficulty } from '../shared/phrases.ts'
import { isScript } from '../src/lib/script.ts'
import { isSpeed } from '../src/lib/speed.ts'
import { loadEnum } from '../src/lib/storage.ts'

const store = (value: string | null) => ({ getItem: () => value })

describe('loadEnum', () => {
  it('returns a saved value the guard accepts', () => {
    expect(loadEnum('k', isScript, 'kanji', store('romaji'))).toBe('romaji')
    expect(loadEnum('k', isSpeed, 'normal', store('slow'))).toBe('slow')
    expect(loadEnum('k', isDifficulty, 'beginner', store('challenge'))).toBe('challenge')
  })

  it('falls back on junk, a missing value, no storage or a throwing store', () => {
    expect(loadEnum('k', isScript, 'kanji', store('cyrillic'))).toBe('kanji')
    expect(loadEnum('k', isSpeed, 'normal', store(null))).toBe('normal')
    expect(loadEnum('k', isScript, 'kanji', null)).toBe('kanji')
    const denied = {
      getItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadEnum('k', isDifficulty, 'beginner', denied)).toBe('beginner')
  })

  it('reads the key it is given', () => {
    const only = { getItem: (k: string) => (k === 'a' ? 'slow' : null) }
    expect(loadEnum('a', isSpeed, 'normal', only)).toBe('slow')
    expect(loadEnum('b', isSpeed, 'normal', only)).toBe('normal')
  })
})
