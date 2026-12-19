// Phrase fixtures shared by the unit suite and the screenshot suite's mock layer: a small lexicon
// with glosses, timings that sum to the silent clip, and a PhraseResult builder.
import type { LangCode } from '../../shared/languages.ts'
import type { GlossEntry, PhraseResult, Span } from '../../shared/types.ts'
import { silentMp3 } from './frames.ts'

/** Long enough to sample every state, short enough that a whole Build up stays quick. */
export const AUDIO_MS = 1500
export const MP3 = silentMp3(AUDIO_MS).toString('base64')

/** A gloss entry with plain defaults; override only the fields a test cares about. */
export function gloss(word: string, chunk = 0, overrides: Partial<GlossEntry> = {}): GlossEntry {
  return { word, reading: '', romaji: '', meaning: word, chunk, ...overrides }
}

type Row = [word: string, reading: string, romaji: string, meaning: string, chunk: number]
interface Lexed {
  natural: string
  literal: string
  gloss: GlossEntry[]
}

// ---- lexicon: [word, reading, romaji, meaning, chunk]
const L = (natural: string, literal: string, rows: Row[]) => ({
  natural,
  literal,
  gloss: rows.map(([word, reading, romaji, meaning, chunk]) =>
    gloss(word, chunk, { reading, romaji, meaning }),
  ),
})
export const LEX: Record<string, Record<LangCode, Lexed>> = {
  'Nice to meet you.': {
    ja: L('はじめまして。', 'First time (meeting).', [
      ['はじめまして', 'はじめまして', 'hajimemashite', 'nice to meet you', 0],
      ['。', '', '', '', 0],
    ]),
    es: L('Mucho gusto.', 'Much pleasure.', [
      ['Mucho', '', '', 'much', 0],
      ['gusto', '', '', 'pleasure', 0],
    ]),
  },
  'Could we have a table for two, please?': {
    ja: L(
      '二人用のテーブルをお願いできますか。',
      'Table for two people (object) can you request?',
      [
        ['二人用', 'ふたりよう', 'futari-you', 'for two people', 0],
        ['の', 'の', 'no', "('s)", 0],
        ['テーブル', 'てーぶる', 'teeburu', 'table', 1],
        ['を', 'を', 'o', '(object)', 1],
        ['お願い', 'おねがい', 'onegai', 'request', 2],
        ['できます', 'できます', 'dekimasu', 'can do', 2],
        ['か', 'か', 'ka', '(question)', 2],
      ],
    ),
    es: L(
      '¿Podríamos tener una mesa para dos, por favor?',
      'Could-we have a table for two, please?',
      [
        ['¿Podríamos', '', '', 'could we', 0],
        ['tener', '', '', 'have', 0],
        ['una', '', '', 'a', 1],
        ['mesa', '', '', 'table', 1],
        ['para', '', '', 'for', 2],
        ['dos', '', '', 'two', 2],
        ['por', '', '', 'for', 3],
        ['favor', '', '', 'favor', 3],
      ],
    ),
  },
  'Where is the bathroom?': {
    ja: L('トイレはどこですか。', 'Bathroom (topic) where is?', [
      ['トイレ', 'といれ', 'toire', 'bathroom', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['どこ', 'どこ', 'doko', 'where', 1],
      ['です', 'です', 'desu', 'is', 1],
      ['か', 'か', 'ka', '(question)', 1],
    ]),
    es: L('¿Dónde está el baño?', 'Where is the bathroom?', [
      ['¿Dónde', '', '', 'where', 0],
      ['está', '', '', 'is', 0],
      ['el', '', '', 'the', 1],
      ['baño', '', '', 'bathroom', 1],
    ]),
  },
  'Thank you very much.': {
    ja: L('どうもありがとうございます。', 'Very thank-you is.', [
      ['どうも', 'どうも', 'doumo', 'very much', 0],
      ['ありがとう', 'ありがとう', 'arigatou', 'thank you', 1],
      ['ございます', 'ございます', 'gozaimasu', '(polite)', 1],
    ]),
    es: L('Muchas gracias.', 'Many thanks.', [
      ['Muchas', '', '', 'many', 0],
      ['gracias', '', '', 'thanks', 0],
    ]),
  },
  'Where is the nearest train station?': {
    ja: L('一番近い駅はどこですか。', 'Nearest station (topic) where is?', [
      ['一番', 'いちばん', 'ichiban', 'most', 0],
      ['近い', 'ちかい', 'chikai', 'near', 0],
      ['駅', 'えき', 'eki', 'station', 1],
      ['は', 'は', 'wa', '(topic)', 1],
      ['どこ', 'どこ', 'doko', 'where', 2],
      ['です', 'です', 'desu', 'is', 2],
      ['か', 'か', 'ka', '(question)', 2],
    ]),
    es: L(
      '¿Dónde está la estación de tren más cercana?',
      'Where is the station of train most near?',
      [
        ['¿Dónde', '', '', 'where', 0],
        ['está', '', '', 'is', 0],
        ['la', '', '', 'the', 1],
        ['estación', '', '', 'station', 1],
        ['de', '', '', 'of', 2],
        ['tren', '', '', 'train', 2],
        ['más', '', '', 'most', 3],
        ['cercana', '', '', 'near', 3],
      ],
    ),
  },
  'I would like the soup without onions.': {
    ja: L('玉ねぎ抜きのスープをお願いします。', 'Onion-less soup (object) please.', [
      ['玉ねぎ', 'たまねぎ', 'tamanegi', 'onion', 0],
      ['抜き', 'ぬき', 'nuki', 'without', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['スープ', 'すーぷ', 'suupu', 'soup', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['お願いします', 'おねがいします', 'onegaishimasu', 'please', 2],
    ]),
    es: L('Quisiera la sopa sin cebolla.', 'I-would-like the soup without onion.', [
      ['Quisiera', '', '', 'I would like', 0],
      ['la', '', '', 'the', 1],
      ['sopa', '', '', 'soup', 1],
      ['sin', '', '', 'without', 2],
      ['cebolla', '', '', 'onion', 2],
    ]),
  },

  'I am hungry.': {
    ja: L('お腹が空きました。', 'Stomach (subject) became empty.', [
      ['お腹', 'おなか', 'onaka', 'stomach', 0],
      ['が', 'が', 'ga', '(subject)', 0],
      ['空きました', 'すきました', 'sukimashita', 'became empty', 1],
    ]),
    es: L('Tengo hambre.', 'I-have hunger.', [
      ['Tengo', '', '', 'I have', 0],
      ['hambre', '', '', 'hunger', 0],
    ]),
  },
  'My name is Sam.': {
    ja: L('私の名前はサムです。', 'My name (topic) Sam is.', [
      ['私', 'わたし', 'watashi', 'I', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['名前', 'なまえ', 'namae', 'name', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['サム', 'さむ', 'samu', 'Sam', 1],
      ['です', 'です', 'desu', 'is', 1],
    ]),
    es: L('Me llamo Sam.', 'Myself I-call Sam.', [
      ['Me', '', '', 'myself', 0],
      ['llamo', '', '', 'I call', 0],
      ['Sam', '', '', 'Sam', 1],
    ]),
  },
  'Could you speak a little more slowly?': {
    ja: L(
      'もう少しゆっくり話していただけますか。',
      'A little more slowly speaking could-you-receive?',
      [
        ['もう', 'もう', 'mou', 'more', 0],
        ['少し', 'すこし', 'sukoshi', 'a little', 0],
        ['ゆっくり', 'ゆっくり', 'yukkuri', 'slowly', 1],
        ['話して', 'はなして', 'hanashite', 'speaking', 2],
        ['いただけます', 'いただけます', 'itadakemasu', 'could you', 2],
        ['か', 'か', 'ka', '(question)', 2],
      ],
    ),
    es: L('¿Podría hablar un poco más despacio?', 'Could-you speak a little more slowly?', [
      ['¿Podría', '', '', 'could you', 0],
      ['hablar', '', '', 'speak', 0],
      ['un', '', '', 'a', 1],
      ['poco', '', '', 'little', 1],
      ['más', '', '', 'more', 2],
      ['despacio', '', '', 'slowly', 2],
    ]),
  },
  'Would it be possible to change my reservation to Friday evening?': {
    ja: L(
      '予約を金曜日の夜に変更することは可能でしょうか。',
      'Reservation (object) Friday-evening to changing (topic) possible?',
      [
        ['予約', 'よやく', 'yoyaku', 'reservation', 0],
        ['を', 'を', 'o', '(object)', 0],
        ['金曜日', 'きんようび', 'kinyoubi', 'Friday', 1],
        ['の', 'の', 'no', "('s)", 1],
        ['夜', 'よる', 'yoru', 'evening', 1],
        ['に', 'に', 'ni', 'to', 1],
        ['変更する', 'へんこうする', 'henkou suru', 'to change', 2],
        ['こと', 'こと', 'koto', '(nominalizer)', 2],
        ['は', 'は', 'wa', '(topic)', 2],
        ['可能', 'かのう', 'kanou', 'possible', 3],
        ['でしょう', 'でしょう', 'deshou', 'would be', 3],
        ['か', 'か', 'ka', '(question)', 3],
      ],
    ),
    es: L(
      '¿Sería posible cambiar mi reserva para el viernes por la noche?',
      'Would-be possible to-change my reservation for the Friday by the night?',
      [
        ['¿Sería', '', '', 'would be', 0],
        ['posible', '', '', 'possible', 0],
        ['cambiar', '', '', 'to change', 1],
        ['mi', '', '', 'my', 1],
        ['reserva', '', '', 'reservation', 1],
        ['para', '', '', 'for', 2],
        ['el', '', '', 'the', 2],
        ['viernes', '', '', 'Friday', 2],
        ['por', '', '', 'by', 3],
        ['la', '', '', 'the', 3],
        ['noche', '', '', 'night', 3],
      ],
    ),
  },
  'Good morning.': {
    ja: L('おはようございます。', 'Early (polite).', [
      ['おはよう', 'おはよう', 'ohayou', 'good morning', 0],
      ['ございます', 'ございます', 'gozaimasu', '(polite)', 0],
    ]),
    es: L('Buenos días.', 'Good days.', [
      ['Buenos', '', '', 'good', 0],
      ['días', '', '', 'days', 0],
    ]),
  },
  'This is an apple.': {
    ja: L('これはりんごです。', 'This (topic) apple is.', [
      ['これ', 'これ', 'kore', 'this', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['りんご', 'りんご', 'ringo', 'apple', 1],
      ['です', 'です', 'desu', 'is', 1],
      ['。', '', '', '', 1],
    ]),
    es: L('Esto es una manzana.', 'This is an apple.', [
      ['Esto', '', '', 'this', 0],
      ['es', '', '', 'is', 0],
      ['una', '', '', 'an', 1],
      ['manzana', '', '', 'apple', 1],
    ]),
  },
  'I like cats and dogs.': {
    ja: L('私は猫と犬が好きです。', 'I (topic) cat and dog (subject) like is.', [
      ['私', 'わたし', 'watashi', 'I', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['猫', 'ねこ', 'neko', 'cat', 1],
      ['と', 'と', 'to', 'and', 1],
      ['犬', 'いぬ', 'inu', 'dog', 1],
      ['が', 'が', 'ga', '(subject)', 2],
      ['好き', 'すき', 'suki', 'like', 2],
      ['です', 'です', 'desu', 'is', 2],
    ]),
    es: L('Me gustan los gatos y los perros.', 'To-me please the cats and the dogs.', [
      ['Me', '', '', 'to me', 0],
      ['gustan', '', '', 'are pleasing', 0],
      ['los', '', '', 'the', 1],
      ['gatos', '', '', 'cats', 1],
      ['y', '', '', 'and', 2],
      ['los', '', '', 'the', 2],
      ['perros', '', '', 'dogs', 2],
    ]),
  },
  'Water, please.': {
    ja: L('水をください。', 'Water (object) please.', [
      ['水', 'みず', 'mizu', 'water', 0],
      ['を', 'を', 'o', '(object)', 0],
      ['ください', 'ください', 'kudasai', 'please give', 1],
      ['。', '', '', '', 1],
    ]),
    es: L('Agua, por favor.', 'Water, please.', [
      ['Agua', '', '', 'water', 0],
      ['por', '', '', 'for', 1],
      ['favor', '', '', 'favor', 1],
    ]),
  },
  'How much is this?': {
    ja: L('これはいくらですか。', 'This (topic) how-much is?', [
      ['これ', 'これ', 'kore', 'this', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['いくら', 'いくら', 'ikura', 'how much', 1],
      ['です', 'です', 'desu', 'is', 1],
      ['か', 'か', 'ka', '(question)', 1],
    ]),
    es: L('¿Cuánto cuesta esto?', 'How-much costs this?', [
      ['¿Cuánto', '', '', 'how much', 0],
      ['cuesta', '', '', 'costs', 0],
      ['esto', '', '', 'this', 1],
    ]),
  },
  'See you tomorrow.': {
    ja: L('また明日。', 'Again tomorrow.', [
      ['また', 'また', 'mata', 'again', 0],
      ['明日', 'あした', 'ashita', 'tomorrow', 1],
      ['。', '', '', '', 1],
    ]),
    es: L('Hasta mañana.', 'Until tomorrow.', [
      ['Hasta', '', '', 'until', 0],
      ['mañana', '', '', 'tomorrow', 1],
    ]),
  },
  'I am happy today.': {
    ja: L('今日は嬉しいです。', 'Today (topic) happy is.', [
      ['今日', 'きょう', 'kyou', 'today', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['嬉しい', 'うれしい', 'ureshii', 'happy', 1],
      ['です', 'です', 'desu', 'is', 1],
    ]),
    es: L('Hoy estoy feliz.', 'Today I-am happy.', [
      ['Hoy', '', '', 'today', 0],
      ['estoy', '', '', 'I am', 1],
      ['feliz', '', '', 'happy', 1],
    ]),
  },
  "I'd like a table by the window.": {
    ja: L('窓際の席をお願いします。', 'Window-side seat please.', [
      ['窓際', 'まどぎわ', 'madogiwa', 'by the window', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['席', 'せき', 'seki', 'seat', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['お願いします', 'おねがいします', 'onegaishimasu', 'please', 2],
    ]),
    es: L('Quisiera una mesa junto a la ventana.', 'I-would-like a table next to the window.', [
      ['Quisiera', '', '', 'I would like', 0],
      ['una', '', '', 'a', 1],
      ['mesa', '', '', 'table', 1],
      ['junto', '', '', 'next', 2],
      ['a', '', '', 'to', 2],
      ['la', '', '', 'the', 3],
      ['ventana', '', '', 'window', 3],
    ]),
  },
}
// Anything not in the lexicon falls back to this, with english kept as typed.
const FALLBACK = LEX["I'd like a table by the window."]!

export function build(english: string, lang: LangCode, { estimated = false } = {}) {
  const base = (LEX[english] ?? { ja: FALLBACK.ja, es: FALLBACK.es })[lang]
  const entries = base.gloss
  const total = entries.reduce((n, g) => n + Math.max(1, g.word.length), 0)
  let t = 150
  const span = AUDIO_MS - 400
  const words = entries.map((g) => {
    const d = (Math.max(1, g.word.length) / total) * span
    const s = { startMs: Math.round(t), endMs: Math.round(t + d) }
    t += d
    return s
  })
  const chunks: Span[] = []
  entries.forEach((g, i) => {
    const c = chunks[g.chunk]
    const w = words[i]!
    if (!c) chunks[g.chunk] = { startMs: w.startMs, endMs: w.endMs }
    else c.endMs = w.endMs
  })
  return {
    natural: base.natural,
    literal: base.literal,
    gloss: entries,
    timings: { words, chunks, estimated },
  }
}

export function phraseResult(
  english: string,
  lang: LangCode,
  over: Partial<PhraseResult> = {},
): PhraseResult {
  const b = build(english, lang)
  return {
    id: null,
    saved: false,
    target_lang: lang,
    english,
    voice_id: lang === 'ja' ? 'Kazuha' : 'Lupe',
    audio_mp3: MP3,
    ...b,
    ...over,
  }
}
