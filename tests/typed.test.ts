import { describe, expect, it } from 'vitest'
import { notHeardWords, scoreMatch, trailingMissFrom } from '../shared/match.ts'
import { foldRomaji, isRomajiInput, moraRomaji } from '../shared/romaji.ts'
import { attemptParts } from '../shared/parts.ts'
import { scoreTyped } from '../shared/typed.ts'
import { chunkBank, joinTokens, similarSounds, soundBank } from '../shared/wordBank.ts'
import { build, gloss } from './fixtures/phrases.ts'

const nice = build('Could we have a table for two, please?', 'ja')

describe('romaji', () => {
  it('names a mora in Hepburn', () => {
    expect(['じ', 'し', 'ちゃ', 'きょ', 'つ', 'ふぁ', 'ン'].map(moraRomaji)).toEqual([
      'ji',
      'shi',
      'cha',
      'kyo',
      'tsu',
      'fa',
      'n',
    ])
  })

  it('recognises Latin-only input and folds long vowels and the particle o', () => {
    expect(isRomajiInput('Ohayou gozaimasu')).toBe(true)
    expect(isRomajiInput('おはよう')).toBe(false)
    expect(isRomajiInput('')).toBe(false)
    expect(foldRomaji('Ohayō')).toBe(foldRomaji('ohayou'))
    expect(foldRomaji('wo')).toBe(foldRomaji('o'))
    expect(foldRomaji('koohii')).toBe(foldRomaji('kōhī'))
    expect(foldRomaji('obaasan')).toBe(foldRomaji('obasan'))
    expect(foldRomaji('oneesan')).toBe(foldRomaji('onesan'))
  })

  it('does not join a long vowel across words', () => {
    const target = { natural: 'kono uchi', gloss: [gloss('この家', 0, { romaji: 'kono uchi' })] }
    expect(scoreTyped('ja', target, 'kono uchi').words[0]?.matched).toBe(true)
    expect(scoreTyped('ja', target, 'konochi').words[0]?.matched).toBe(false)
  })
})

describe('typed Japanese', () => {
  it('matches romaji typed for the whole phrase', () => {
    const typed = 'futari-you no teeburu o onegai dekimasu ka'
    const result = scoreTyped('ja', nice, typed)
    expect(result.words.every((w) => w.matched === true)).toBe(true)
    expect(result.words[0]?.text).toBe('二人用')
  })

  it('marks the words left out, and leaves kana input to the ordinary match', () => {
    const result = scoreTyped('ja', nice, 'futari-you no teeburu')
    expect(notHeardWords(result.words)).toEqual(['を', 'お願い', 'できます', 'か'])
    expect(scoreTyped('ja', nice, 'ふたりよう')).toEqual(scoreMatch('ja', nice, 'ふたりよう'))
  })
})

describe('trailingMissFrom', () => {
  const w = (...m: Array<boolean | null>) => m.map((matched) => ({ text: 'x', matched }))
  it('finds where an attempt stopped', () => {
    expect(trailingMissFrom(w(true, true, false, false))).toBe(2)
    expect(trailingMissFrom(w(true, null, false))).toBe(2)
  })
  it('is -1 for a miss before a heard word, all heard, or nothing heard', () => {
    expect(trailingMissFrom(w(true, false, true))).toBe(-1)
    expect(trailingMissFrom(w(true, true))).toBe(-1)
    expect(trailingMissFrom(w(false, false))).toBe(-1)
  })
})

describe('word bank', () => {
  it('offers each chunk and two decoys, never in the answer order', () => {
    const answer = ['二人用の', 'テーブルを', 'お願いできますか']
    const bank = chunkBank('ja', nice.gloss, 'Could we have a table')
    expect(bank).toHaveLength(answer.length + 2)
    expect(answer.every((text) => bank.some((t) => t.text === text))).toBe(true)
    expect(bank.map((t) => t.text).filter((t) => answer.includes(t))).not.toEqual(answer)
    expect(new Set(bank.map((t) => t.id)).size).toBe(bank.length)
    expect(chunkBank('ja', nice.gloss, 'Could we have a table')).toEqual(bank)
  })

  it.each([
    ['it', 'dov\u2019è'],
    ['it', 'BUONGIORNO'],
    ['es', 'Dónde está'],
    ['es', 'GRACIAS.'],
  ] as const)('never offers a decoy that repeats a correct chunk (%s %s)', (lang, word) => {
    const entries = [gloss(word, 0), gloss('casa', 1)]
    const key = (text: string) =>
      text
        .normalize('NFD')
        .replace(/\p{M}|[^\p{L}\p{N}]/gu, '')
        .toLowerCase()
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) {
      const keys = chunkBank(lang, entries, seed).map((t) => key(t.text))
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('builds a word from its sounds', () => {
    const bank = soundBank('ja', gloss('ありがとう', 0, { reading: 'ありがとう' }))
    expect(
      joinTokens(
        bank.filter((t) => t.id.startsWith('s')).toSorted((a, b) => a.id.localeCompare(b.id)),
        '',
      ),
    ).toBe('ありがとう')
  })
})

describe('typed attempts rate words only', () => {
  it('judges Japanese typed in romaji by word and never by sound', () => {
    const { missedIds, parts } = attemptParts('ja', nice, 'futari-you no teeburu', { typed: true })
    expect(parts.every((p) => p.kind === 'word')).toBe(true)
    expect(missedIds).toContain('ja:w:お願い')
    expect(missedIds.every((id) => id.startsWith('ja:w:'))).toBe(true)
  })
})

describe('romaji spelled the other way in the translation', () => {
  it('scores the Hepburn spelling of a word the model wrote as "masita"', () => {
    const target = {
      natural: '忘れました',
      gloss: [gloss('忘れました', 0, { reading: 'わすれました', romaji: 'wasuremasita' })],
    }
    expect(scoreTyped('ja', target, 'wasuremashita').percent).toBe(100)
  })
})

describe('the particle を typed either way', () => {
  it.each(['o', 'wo'])('matches when the translation spells it "%s"', (spelling) => {
    const target = {
      natural: '水を',
      gloss: [
        gloss('水', 0, { reading: 'みず', romaji: 'mizu' }),
        gloss('を', 0, { reading: 'を', romaji: spelling }),
      ],
    }
    expect(scoreTyped('ja', target, 'mizu o').percent).toBe(100)
    expect(scoreTyped('ja', target, 'mizu wo').percent).toBe(100)
  })
})

describe('sound bank decoys', () => {
  it('offers sounds that are easy to confuse with the word, not unrelated ones', () => {
    const to = gloss('と', 0, { reading: 'と' })
    const tiles = soundBank('ja', to).map((t) => t.text)
    expect(tiles).toHaveLength(3)
    expect(tiles).toContain('と')
    expect(
      tiles
        .filter((t) => t !== 'と')
        .every((t) => ['ど', 'た', 'て', 'だ', 'で', 'ち', 'づ', 'ぢ', 'つ'].includes(t)),
    ).toBe(true)
    expect(similarSounds('ja', 'と')[0]).toBe('ど')
    expect(similarSounds('ja', 'きょ')[0]).toBe('ぎょ')
    expect(similarSounds('es', 'pa')).toContain('ba')
    expect(similarSounds('es', 'ta')).toContain('da')
    expect(similarSounds('it', 'ta')).toContain('da')
    expect(similarSounds('it', 'chi')).toContain('ci')
    expect(similarSounds('it', 'sco')).toContain('so')
    expect(similarSounds('it', 'gno')).not.toContain('gno')
  })
})
