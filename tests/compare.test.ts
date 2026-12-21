import { describe, expect, it } from 'vitest'
import { compareSentences, missingParts, type CompareUnit } from '../src/lib/compare.ts'
import { ownPhraseKey } from '../src/lib/learnKey.ts'
import { recordMeantAttempt } from '../src/lib/learn.ts'
import { createLocalStore } from '../src/lib/learnLocal.ts'
import type { LangCode } from '../shared/languages.ts'
import type { Translation } from '../shared/types.ts'
import { gloss } from './fixtures/phrases.ts'
import { MEANT_ENGLISH, meaningFixture, meantResult } from './fixtures/spoken.ts'

type Row = [word: string, meaning: string, chunk: number, reading?: string]

const ja = (natural: string, rows: Row[]): Translation => ({
  natural,
  literal: '',
  gloss: rows.map(([word, meaning, chunk, reading = word]) =>
    gloss(word, chunk, { meaning, reading, romaji: reading }),
  ),
})

/** A Spanish or Italian sentence, a gloss entry per word. */
const latin = (natural: string): Translation => ({
  natural,
  literal: '',
  gloss: natural.split(' ').map((w, i) => gloss(w.replace(/[^\p{L}']/gu, ''), i, { meaning: w })),
})

const run = (lang: LangCode, said: Translation, natural: Translation, text = said.natural) =>
  compareSentences(lang, { text, translation: said }, natural, 'kanji')

const marks = (units: readonly CompareUnit[]) => units.map((u) => [u.text, u.status])
const statuses = (units: readonly CompareUnit[]) => [...new Set(units.map((u) => u.status))]

describe('what was said beside what was meant', () => {
  const sides = (lang: LangCode) => {
    const said = meaningFixture(lang)
    if (!said.understood) throw new Error('fixture')
    const meant = meantResult(lang)
    expect(meant.english).toBe(MEANT_ENGLISH)
    return run(lang, said, meant)
  }

  it('marks Japanese by chunk and names the missing one with its reading and English', () => {
    const c = sides('ja')
    expect(marks(c.said)).toEqual([
      ['水を', 'kept'],
      ['ください', 'kept'],
    ])
    expect(marks(c.natural)).toEqual([
      ['氷なしで', 'missing'],
      ['水を', 'kept'],
      ['ください', 'kept'],
    ])
    expect(missingParts('ja', c.natural)).toEqual([
      { text: '氷なしで', note: 'koori nashi de, without ice' },
    ])
  })

  it.each([
    ['es', 'sin hielo'],
    ['it', 'senza ghiaccio'],
  ] as const)('names neighbouring %s words together', (lang, text) => {
    expect(missingParts(lang, sides(lang).natural)).toEqual([{ text, note: 'without ice' }])
  })

  it.each([
    ['es', 'Por favor, agua sin hielo.', 'Agua sin hielo, por favor.'],
    ['it', 'Oggi vado a casa.', 'Vado a casa oggi.'],
  ] as const)('reads reordered %s words as a different order, not missing', (lang, a, b) => {
    const c = run(lang, latin(a), latin(b))
    expect(statuses(c.natural).toSorted()).toEqual(['kept', 'moved'])
    expect(statuses(c.said).toSorted()).toEqual(['kept', 'moved'])
    expect(missingParts(lang, c.natural)).toEqual([])
    expect(c.missedWords).toEqual([])
    expect(c.differs).toBe(true)
    expect(c.percent).toBe(100)
  })

  it('reads a reordered Japanese word as a different order', () => {
    const said = ja('東京に明日行きます', [
      ['東京', 'Tokyo', 0, 'とうきょう'],
      ['に', 'to', 0],
      ['明日', 'tomorrow', 1, 'あした'],
      ['行きます', 'go', 2, 'いきます'],
    ])
    const natural = ja('明日東京に行きます', [
      ['明日', 'tomorrow', 0, 'あした'],
      ['東京', 'Tokyo', 1, 'とうきょう'],
      ['に', 'to', 1],
      ['行きます', 'go', 2, 'いきます'],
    ])
    const c = run('ja', said, natural)
    expect(marks(c.natural)).toContainEqual(['明日', 'moved'])
    expect(c.missedWords).toEqual([])
  })

  it.each([
    ['みず', '水'],
    ['わたし', '私'],
    ['おいしい', '美味しい'],
  ])('takes %s and %s for one word, in both rows', (kana, kanji) => {
    const said = ja(`${kana}を下さい`, [
      [kana, 'x', 0, kana],
      ['を', '(object)', 0],
      ['下さい', 'please give', 1, 'ください'],
    ])
    const natural = ja(`${kanji}をください`, [
      [kanji, 'x', 0, kana],
      ['を', '(object)', 0],
      ['ください', 'please give', 1],
    ])
    const c = run('ja', said, natural)
    expect(statuses(c.said)).toEqual(['kept'])
    expect(statuses(c.natural)).toEqual(['kept'])
    expect(c.differs).toBe(false)
  })

  it('matches one word on a side with the two that spell it on the other', () => {
    const said = ja('氷なしで', [
      ['氷', 'ice', 0, 'こおり'],
      ['なしで', 'without', 0],
    ])
    const natural = ja('氷なしで', [
      ['氷', 'ice', 0, 'こおり'],
      ['なし', 'without', 0],
      ['で', 'with', 0],
    ])
    expect(run('ja', said, natural).differs).toBe(false)
  })

  it.each([
    ['es', 'Quiero agua fría ahora.', 'Quiero agua fría.', 'ahora.'],
    ['it', 'Vorrei un caffè adesso.', 'Vorrei un caffè.', 'adesso.'],
  ] as const)('marks an extra %s word in the learner row only', (lang, a, b, extra) => {
    const c = run(lang, latin(a), latin(b))
    expect(marks(c.said)).toContainEqual([extra, 'extra'])
    expect(statuses(c.natural)).toEqual(['kept'])
    expect(c.missedWords).toEqual([])
  })

  it('marks an extra Japanese word in the learner row only', () => {
    const word: Row = ['水', 'water', 0, 'みず']
    const c = run('ja', ja('水ね', [word, ['ね', 'right', 1]]), ja('水', [word]))
    expect(marks(c.said)).toContainEqual(['ね', 'extra'])
    expect(statuses(c.natural)).toEqual(['kept'])
  })

  it('takes accent strictness from the learner for both rows', () => {
    const natural = latin('Perché è qui.')
    const typed = run('it', latin('Perche e qui.'), natural)
    expect(typed.differs).toBe(false)
    const accented = run('it', latin('Perche è qui.'), natural)
    expect(marks(accented.natural)).toContainEqual(['Perché', 'missing'])
    expect(marks(accented.said)).toContainEqual(['Perche', 'extra'])
  })

  it.each([
    ['es', 'agua sin yelo', 'Agua sin hielo.', ['yelo', 'extra'], ['hielo.', 'missing']],
    ['it', 'acqua senza giaccio', 'Acqua senza ghiaccio.', ['giaccio', 'extra'], null],
  ] as const)(
    'holds the %s transcript, not the model rewrite, against it',
    (lang, raw, fixed, own, missed) => {
      const model = latin(fixed)
      const c = run(lang, model, model, raw)
      expect(marks(c.said)).toContainEqual(own)
      if (missed) expect(marks(c.natural)).toContainEqual(missed)
      expect(c.missedWords).toHaveLength(1)
    },
  )

  it('holds the Japanese transcript against it when the model added a particle', () => {
    const fixed = ja('水をください', [
      ['水', 'water', 0, 'みず'],
      ['を', '(object)', 0],
      ['ください', 'please give', 1],
    ])
    const c = run('ja', fixed, fixed, 'みず ください')
    expect(marks(c.said)).toEqual([
      ['みず', 'kept'],
      ['ください', 'kept'],
    ])
    expect(marks(c.natural)).toContainEqual(['を', 'missing'])
  })

  it('shows text the model replaced as the learner wrote it', () => {
    const fixed = ja('水をください', [
      ['水', 'water', 0, 'みず'],
      ['を', '(object)', 0],
      ['ください', 'please give', 1],
    ])
    const c = run('ja', fixed, fixed, '水をくれ')
    expect(marks(c.said)).toContainEqual(['くれ', 'extra'])
    expect(c.natural.at(-1)).toMatchObject({ text: 'ください', status: 'missing' })
  })

  it('stores the misses it shows', async () => {
    const c = sides('ja')
    const store = createLocalStore({ getItem: () => null, setItem: () => {} })
    const meant = meantResult('ja')
    const recorded = await recordMeantAttempt(store, {
      lang: 'ja',
      phraseKey: 'k',
      translation: meant,
      missedWords: new Set(c.missedWords),
      matchPercent: c.percent,
    })
    expect(recorded.missed.map((p) => p.surface).join('')).toBe(
      missingParts('ja', c.natural)
        .map((m) => m.text)
        .join(''),
    )
  })

  it('keys a sentence of the learner apart from the sample phrases', () => {
    expect(ownPhraseKey('水をください')).toBe('own:水をください')
  })
})
