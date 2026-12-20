import { describe, expect, it } from 'vitest'
import {
  japaneseMorae,
  missedSounds,
  soundHeard,
  soundsOfWord,
  firstMiss,
} from '../shared/sounds.ts'
import { latinSyllables } from '../shared/syllables.ts'
import { gloss } from './fixtures/phrases.ts'

describe('japaneseMorae', () => {
  it('splits kana into morae, joining small kana and counting っ, ん and ー', () => {
    expect(japaneseMorae('いつ')).toEqual(['い', 'つ'])
    expect(japaneseMorae('きょう')).toEqual(['きょ', 'う'])
    expect(japaneseMorae('がっこう')).toEqual(['が', 'っ', 'こ', 'う'])
    expect(japaneseMorae('ラーメン')).toEqual(['ら', 'ー', 'め', 'ん'])
  })
})

describe('spanishSyllables', () => {
  it.each([
    ['gustaría', ['gus', 'ta', 'rí', 'a']],
    ['agua', ['a', 'gua']],
    ['por', ['por']],
    ['favor', ['fa', 'vor']],
    ['estación', ['es', 'ta', 'ción']],
    ['instante', ['ins', 'tan', 'te']],
    ['problema', ['pro', 'ble', 'ma']],
    ['perro', ['pe', 'rro']],
    ['mucho', ['mu', 'cho']],
    ['queso', ['que', 'so']],
    ['país', ['pa', 'ís']],
    ['hoy', ['hoy']],
    ['museo', ['mu', 'se', 'o']],
    ['¿Podríamos', ['po', 'drí', 'a', 'mos']],
  ])('%s', (word, syllables) => {
    expect(latinSyllables('es', word)).toEqual(syllables)
  })
})

describe('italian syllables', () => {
  it.each([
    ['gnocchi', ['gnoc', 'chi']],
    ['famiglia', ['fa', 'mi', 'glia']],
    ['sciarpa', ['sciar', 'pa']],
    ['città', ['cit', 'tà']],
    ['perché', ['per', 'ché']],
    ['ragazzo', ['ra', 'gaz', 'zo']],
    ['buongiorno', ['buon', 'gior', 'no']],
    ['pasta', ['pa', 'sta']],
    ['strada', ['stra', 'da']],
    ['acqua', ['ac', 'qua']],
    ['gli', ['gli']],
    ['scena', ['sce', 'na']],
    ['scuola', ['scuo', 'la']],
    ['grazie', ['gra', 'zie']],
    ['paese', ['pa', 'e', 'se']],
    ['chiave', ['chia', 've']],
    ['ghiaccio', ['ghiac', 'cio']],
    ['per favore', ['per', 'fa', 'vo', 're']],
    ['rosso', ['ros', 'so']],
    ['posso', ['pos', 'so']],
    ['passaporto', ['pas', 'sa', 'por', 'to']],
    ['interessante', ['in', 'te', 'res', 'san', 'te']],
    ['possibile', ['pos', 'si', 'bi', 'le']],
    ['aiuto', ['a', 'iu', 'to']],
    ['gioia', ['gio', 'ia']],
    ['noia', ['no', 'ia']],
    ['maiale', ['ma', 'ia', 'le']],
    ['buio', ['bu', 'io']],
    ['sdraio', ['sdra', 'io']],
    ['aiuola', ['a', 'iuo', 'la']],
    ['più', ['più']],
    ['giù', ['giù']],
    ['poiché', ['poi', 'ché']],
    ['qui', ['qui']],
  ])('%s', (word, syllables) => {
    expect(word.split(' ').flatMap((w) => latinSyllables('it', w))).toEqual(syllables)
  })

  it("reports nothing missed for a correct dov'è", () => {
    const target = {
      natural: "Dov'è il bagno?",
      gloss: [gloss("Dov'è"), gloss('il'), gloss('bagno')],
    }
    expect(soundsOfWord('it', gloss("Dov'è"))).toEqual(['dov', 'è'])
    expect(missedSounds('it', target, "dov'è il bagno")).toEqual([])
    expect(missedSounds('it', target, "Dov'è il bagno?")).toEqual([])
    expect(missedSounds('it', target, 'dov\u2019è il bagno')).toEqual([])
  })

  it('misses the accented è when a spoken transcript says e', () => {
    const target = {
      natural: 'Questa è una mela',
      gloss: [gloss('Questa'), gloss('è'), gloss('una'), gloss('mela')],
    }
    expect(missedSounds('it', target, 'questa e una mela città')).toEqual([
      { unit: 'è', wordIndex: 1, position: 0 },
    ])
    expect(missedSounds('it', target, 'questa e una mela')).toEqual([])
  })

  it('finds the syllable an Italian transcript cut short', () => {
    const target = { natural: 'Una famiglia', gloss: [gloss('Una'), gloss('famiglia')] }
    expect(missedSounds('it', target, 'una famiglia')).toEqual([])
    expect(missedSounds('it', target, 'una fami')).toEqual([
      { unit: 'glia', wordIndex: 1, position: 2 },
    ])
    expect(soundsOfWord('it', gloss('perché'))).toEqual(['per', 'ché'])
  })
})

describe('missedSounds', () => {
  const itsu = { natural: 'いつ', gloss: [gloss('いつ', 0, { reading: 'いつ' })] }

  it('finds the mora missing from a word that was heard in part', () => {
    expect(missedSounds('ja', itsu, 'い')).toEqual([{ unit: 'つ', wordIndex: 0, position: 1 }])
  })

  it('reports nothing when the whole phrase was heard, in any script', () => {
    expect(missedSounds('ja', itsu, 'いつ')).toEqual([])
    const water = {
      natural: '水をください。',
      gloss: [
        gloss('水', 0, { reading: 'みず' }),
        gloss('を', 0, { reading: 'を' }),
        gloss('ください', 0, { reading: 'ください' }),
        gloss('。'),
      ],
    }
    expect(missedSounds('ja', water, '水をください')).toEqual([])
  })

  it('names the word index of each miss in a longer phrase', () => {
    const station = {
      natural: '駅はどこですか。',
      gloss: [
        gloss('駅', 0, { reading: 'えき' }),
        gloss('は', 0, { reading: 'は' }),
        gloss('どこ', 0, { reading: 'どこ' }),
        gloss('ですか', 0, { reading: 'ですか' }),
      ],
    }
    const misses = missedSounds('ja', station, 'えきはどこです')
    expect(misses).toEqual([{ unit: 'か', wordIndex: 3, position: 2 }])
  })

  it('finds the syllable of a Spanish word the transcript cut short', () => {
    const target = {
      natural: 'Me gustaría agua.',
      gloss: [gloss('Me'), gloss('gustaría'), gloss('agua')],
    }
    expect(missedSounds('es', target, 'me gusta agua')).toEqual([
      { unit: 'rí', wordIndex: 1, position: 2 },
      { unit: 'a', wordIndex: 1, position: 3 },
    ])
    expect(missedSounds('es', target, 'Me gustaría agua')).toEqual([])
    expect(missedSounds('es', target, 'me gustaria agua')).toEqual([])
  })

  it('lists the sounds of one word for the part catalog', () => {
    expect(soundsOfWord('ja', gloss('水', 0, { reading: 'みず' }))).toEqual(['み', 'ず'])
    expect(soundsOfWord('es', gloss('gustaría'))).toEqual(['gus', 'ta', 'rí', 'a'])
  })
})

describe('soundHeard and firstMiss', () => {
  const tsu = gloss('いつ', 0, { reading: 'いつ' })

  it('checks one sound in a word said alone', () => {
    expect(soundHeard('ja', tsu, 'つ', 'いつ')).toBe(true)
    expect(soundHeard('ja', tsu, 'つ', 'い')).toBe(false)
    expect(soundHeard('es', gloss('gustaría'), 'rí', 'gustaria')).toBe(true)
  })

  it('picks the first sound not heard, in reading order', () => {
    const misses = [
      { unit: 'つ', wordIndex: 0, position: 1 },
      { unit: 'ず', wordIndex: 1, position: 1 },
      { unit: 'ず', wordIndex: 2, position: 1 },
    ]
    expect(firstMiss(misses)?.unit).toBe('つ')
    expect(firstMiss([])).toBeNull()
  })
})

describe('a Latin-only transcript', () => {
  const target = { natural: 'いつ', gloss: [gloss('いつ', 0, { reading: 'いつ' })] }

  it('misses every sound when spoken, and none when typed', () => {
    expect(missedSounds('ja', target, 'OK').map((m) => m.unit)).toEqual(['い', 'つ'])
    expect(missedSounds('ja', target, 'itsu', { typed: true })).toEqual([])
    expect(missedSounds('ja', target, 'いつ')).toEqual([])
  })
})
