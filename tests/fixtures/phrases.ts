// Phrase fixtures shared by the unit suite and the screenshot suite's mock layer: a small lexicon
// with glosses, timings that sum to the silent clip, and a PhraseResult builder.
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { GlossEntry, PhraseResult, Span } from '../../shared/types.ts'
import { silentMp3 } from './frames.ts'
import { ITALIAN } from './italian.ts'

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
const SPANISH_JAPANESE: Record<string, Record<'ja' | 'es', Lexed>> = {
  'Nice to meet you.': {
    ja: L('はじめまして。', 'First time (meeting).', [
      ['はじめまして', 'はじめまして', 'hajimemashite', 'nice to meet you', 0],
      ['。', '', '', '', 0],
    ]),
    es: L('Mucho gusto.', 'Much pleasure.', [
      ['Mucho', '', '', 'much', 0],
      ['gusto', '', '', 'pleasure (nice to meet you)', 0],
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
      ['空きました', 'すきました', 'sukimashita', 'became empty (hungry)', 1],
    ]),
    es: L('Tengo hambre.', 'I-have hunger.', [
      ['Tengo', '', '', 'I have', 0],
      ['hambre', '', '', 'hunger (hungry)', 0],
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
    es: L('Me gustan los gatos y los perros.', 'To-me are-pleasing the cats and the dogs.', [
      ['Me', '', '', 'to me', 0],
      ['gustan', '', '', 'are pleasing (I like)', 0],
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
  'What time does the museum open?': {
    ja: L('博物館は何時に開きますか。', 'Museum (topic) what-time at opens?', [
      ['博物館', 'はくぶつかん', 'hakubutsukan', 'museum', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['何時', 'なんじ', 'nanji', 'what time', 1],
      ['に', 'に', 'ni', 'at', 1],
      ['開きます', 'あきます', 'akimasu', 'opens', 2],
      ['か', 'か', 'ka', '(question)', 2],
    ]),
    es: L('¿A qué hora abre el museo?', 'At what hour opens the museum?', [
      ['¿A', '', '', 'at', 0],
      ['qué', '', '', 'what', 0],
      ['hora', '', '', 'time', 0],
      ['abre', '', '', 'opens', 1],
      ['el', '', '', 'the', 2],
      ['museo', '', '', 'museum', 2],
    ]),
  },
  'Do you accept credit cards?': {
    ja: L('クレジットカードは使えますか。', 'Credit card (topic) can-use?', [
      ['クレジットカード', 'くれじっとかーど', 'kurejitto kaado', 'credit card', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['使えます', 'つかえます', 'tsukaemasu', 'can be used', 1],
      ['か', 'か', 'ka', '(question)', 1],
    ]),
    es: L('¿Aceptan tarjetas de crédito?', 'Do-you-accept cards of credit?', [
      ['¿Aceptan', '', '', 'do you accept', 0],
      ['tarjetas', '', '', 'cards', 1],
      ['de', '', '', 'of', 1],
      ['crédito', '', '', 'credit', 1],
    ]),
  },
  'I need to see a doctor.': {
    ja: L('医者に診てもらいたいです。', 'Doctor by examine-receive want is.', [
      ['医者', 'いしゃ', 'isha', 'doctor', 0],
      ['に', 'に', 'ni', '(by)', 0],
      ['診て', 'みて', 'mite', 'examine', 1],
      ['もらいたい', 'もらいたい', 'moraitai', 'want to have done', 1],
      ['です', 'です', 'desu', 'is', 1],
    ]),
    es: L('Necesito ver a un médico.', 'I-need to-see to a doctor.', [
      ['Necesito', '', '', 'I need', 0],
      ['ver', '', '', 'see', 1],
      ['a', '', '', 'to', 1],
      ['un', '', '', 'a', 2],
      ['médico', '', '', 'doctor', 2],
    ]),
  },
  'Does this bus go to the city center?': {
    ja: L('このバスは市の中心に行きますか。', 'This bus (topic) city (of) center to goes?', [
      ['この', 'この', 'kono', 'this', 0],
      ['バス', 'ばす', 'basu', 'bus', 0],
      ['は', 'は', 'wa', '(topic)', 0],
      ['市', 'し', 'shi', 'city', 1],
      ['の', 'の', 'no', "('s)", 1],
      ['中心', 'ちゅうしん', 'chuushin', 'center', 1],
      ['に', 'に', 'ni', 'to', 2],
      ['行きます', 'いきます', 'ikimasu', 'goes', 2],
      ['か', 'か', 'ka', '(question)', 2],
    ]),
    es: L('¿Este autobús va al centro de la ciudad?', 'This bus goes to-the center of the city?', [
      ['¿Este', '', '', 'this', 0],
      ['autobús', '', '', 'bus', 0],
      ['va', '', '', 'goes', 1],
      ['al', '', '', 'to the', 1],
      ['centro', '', '', 'center', 2],
      ['de', '', '', 'of', 2],
      ['la', '', '', 'the', 2],
      ['ciudad', '', '', 'city', 2],
    ]),
  },
  'Could I have the check, please?': {
    ja: L('お会計をお願いします。', 'The-check (object) please.', [
      ['お会計', 'おかいけい', 'okaikei', 'the check', 0],
      ['を', 'を', 'o', '(object)', 0],
      ['お願いします', 'おねがいします', 'onegaishimasu', 'please', 1],
    ]),
    es: L('¿Me trae la cuenta, por favor?', 'To-me bring the check, please?', [
      ['¿Me', '', '', 'to me', 0],
      ['trae', '', '', 'bring', 0],
      ['la', '', '', 'the', 1],
      ['cuenta', '', '', 'check', 1],
      ['por', '', '', 'for', 2],
      ['favor', '', '', 'favor', 2],
    ]),
  },
  'I think I lost my bag on the train.': {
    ja: L('電車でかばんをなくしたと思います。', 'Train on bag (object) lost that I-think.', [
      ['電車', 'でんしゃ', 'densha', 'train', 0],
      ['で', 'で', 'de', 'on', 0],
      ['かばん', 'かばん', 'kaban', 'bag', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['なくした', 'なくした', 'nakushita', 'lost', 2],
      ['と', 'と', 'to', '(that)', 3],
      ['思います', 'おもいます', 'omoimasu', 'I think', 3],
    ]),
    es: L('Creo que perdí mi bolso en el tren.', 'I-think that I-lost my bag on the train.', [
      ['Creo', '', '', 'I think', 0],
      ['que', '', '', 'that', 0],
      ['perdí', '', '', 'I lost', 1],
      ['mi', '', '', 'my', 2],
      ['bolso', '', '', 'bag', 2],
      ['en', '', '', 'on', 3],
      ['el', '', '', 'the', 3],
      ['tren', '', '', 'train', 3],
    ]),
  },
  'What is the wifi password?': {
    ja: L('ワイファイのパスワードは何ですか。', 'Wifi (of) password (topic) what is?', [
      ['ワイファイ', 'わいふぁい', 'waifai', 'wifi', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['パスワード', 'ぱすわーど', 'pasuwaado', 'password', 1],
      ['は', 'は', 'wa', '(topic)', 1],
      ['何', 'なん', 'nan', 'what', 2],
      ['です', 'です', 'desu', 'is', 2],
      ['か', 'か', 'ka', '(question)', 2],
    ]),
    es: L('¿Cuál es la contraseña del wifi?', 'Which is the password of-the wifi?', [
      ['¿Cuál', '', '', 'what', 0],
      ['es', '', '', 'is', 0],
      ['la', '', '', 'the', 1],
      ['contraseña', '', '', 'password', 1],
      ['del', '', '', 'of the', 2],
      ['wifi', '', '', 'wifi', 2],
    ]),
  },
  'I am just looking, thank you.': {
    ja: L('見ているだけです、ありがとうございます。', 'Looking only is, thank-you is.', [
      ['見ている', 'みている', 'miteiru', 'looking', 0],
      ['だけ', 'だけ', 'dake', 'only', 0],
      ['です', 'です', 'desu', 'is', 0],
      ['ありがとう', 'ありがとう', 'arigatou', 'thank you', 1],
      ['ございます', 'ございます', 'gozaimasu', '(polite)', 1],
    ]),
    es: L('Solo estoy mirando, gracias.', 'Only I-am looking, thanks.', [
      ['Solo', '', '', 'only', 0],
      ['estoy', '', '', 'I am', 0],
      ['mirando', '', '', 'looking', 0],
      ['gracias', '', '', 'thanks', 1],
    ]),
  },
  'Could you tell me where the nearest station is?': {
    ja: L(
      '一番近い駅がどこか教えていただけますか。',
      'Nearest station (subject) where (whether) tell could-you-receive?',
      [
        ['一番', 'いちばん', 'ichiban', 'most', 0],
        ['近い', 'ちかい', 'chikai', 'near', 0],
        ['駅', 'えき', 'eki', 'station', 1],
        ['が', 'が', 'ga', '(subject)', 1],
        ['どこ', 'どこ', 'doko', 'where', 2],
        ['か', 'か', 'ka', '(whether)', 2],
        ['教えて', 'おしえて', 'oshiete', 'tell', 3],
        ['いただけます', 'いただけます', 'itadakemasu', 'could you', 3],
        ['か', 'か', 'ka', '(question)', 3],
      ],
    ),
    es: L(
      '¿Podría decirme dónde está la estación más cercana?',
      'Could-you tell-me where is the station most near?',
      [
        ['¿Podría', '', '', 'could you', 0],
        ['decirme', '', '', 'tell me', 0],
        ['dónde', '', '', 'where', 1],
        ['está', '', '', 'is', 1],
        ['la', '', '', 'the', 2],
        ['estación', '', '', 'station', 2],
        ['más', '', '', 'most', 3],
        ['cercana', '', '', 'near', 3],
      ],
    ),
  },
  'I would like to try the dish you recommended.': {
    ja: L('おすすめの料理を食べてみたいです。', 'Recommended dish (object) eat-try want is.', [
      ['おすすめ', 'おすすめ', 'osusume', 'recommendation', 0],
      ['の', 'の', 'no', "('s)", 0],
      ['料理', 'りょうり', 'ryouri', 'dish', 1],
      ['を', 'を', 'o', '(object)', 1],
      ['食べて', 'たべて', 'tabete', 'eat', 2],
      ['みたい', 'みたい', 'mitai', 'want to try', 2],
      ['です', 'です', 'desu', 'is', 2],
    ]),
    es: L(
      'Me gustaría probar el plato que usted recomendó.',
      'To-me it-would-please to-try the dish that you recommended.',
      [
        ['Me', '', '', 'to me', 0],
        ['gustaría', '', '', 'would please', 0],
        ['probar', '', '', 'try', 1],
        ['el', '', '', 'the', 2],
        ['plato', '', '', 'dish', 2],
        ['que', '', '', 'that', 3],
        ['usted', '', '', 'you', 3],
        ['recomendó', '', '', 'recommended', 3],
      ],
    ),
  },
  'It has been raining all day, so I stayed home.': {
    ja: L(
      '一日中雨が降っていたので、家にいました。',
      'All-day rain (subject) was-falling so, home at stayed.',
      [
        ['一日中', 'いちにちじゅう', 'ichinichijuu', 'all day', 0],
        ['雨', 'あめ', 'ame', 'rain', 0],
        ['が', 'が', 'ga', '(subject)', 0],
        ['降っていた', 'ふっていた', 'futteita', 'was falling', 1],
        ['ので', 'ので', 'node', 'so', 1],
        ['家', 'いえ', 'ie', 'home', 2],
        ['に', 'に', 'ni', 'at', 2],
        ['いました', 'いました', 'imashita', 'stayed', 2],
      ],
    ),
    es: L(
      'Ha llovido todo el día, así que me quedé en casa.',
      'It-has rained all the day, so that myself I-stayed at home.',
      [
        ['Ha', '', '', 'has', 0],
        ['llovido', '', '', 'rained', 0],
        ['todo', '', '', 'all', 1],
        ['el', '', '', 'the', 1],
        ['día', '', '', 'day', 1],
        ['así', '', '', 'so', 2],
        ['que', '', '', 'that', 2],
        ['me', '', '', 'myself', 3],
        ['quedé', '', '', 'I stayed', 3],
        ['en', '', '', 'at', 4],
        ['casa', '', '', 'home', 4],
      ],
    ),
  },
  'If I had left earlier, I would not have missed the train.': {
    ja: L(
      'もっと早く出ていれば、電車に乗り遅れませんでした。',
      'More early had-left if, train to would-not-miss (past).',
      [
        ['もっと', 'もっと', 'motto', 'more', 0],
        ['早く', 'はやく', 'hayaku', 'early', 0],
        ['出ていれば', 'でていれば', 'deteireba', 'if I had left', 1],
        ['電車', 'でんしゃ', 'densha', 'train', 2],
        ['に', 'に', 'ni', '(to)', 2],
        ['乗り遅れません', 'のりおくれません', 'noriokuremasen', 'would not miss', 3],
        ['でした', 'でした', 'deshita', '(past)', 3],
      ],
    ),
    es: L(
      'Si hubiera salido antes, no habría perdido el tren.',
      'If I-had left earlier, not I-would-have missed the train.',
      [
        ['Si', '', '', 'if', 0],
        ['hubiera', '', '', 'I had', 0],
        ['salido', '', '', 'left', 0],
        ['antes', '', '', 'earlier', 1],
        ['no', '', '', 'not', 2],
        ['habría', '', '', 'would have', 2],
        ['perdido', '', '', 'missed', 2],
        ['el', '', '', 'the', 3],
        ['tren', '', '', 'train', 3],
      ],
    ),
  },
  'I wonder whether the shop is still open on Sundays.': {
    ja: L(
      'その店は日曜日もまだ開いているでしょうか。',
      'That shop (topic) Sunday also still open would-be?',
      [
        ['その', 'その', 'sono', 'that', 0],
        ['店', 'みせ', 'mise', 'shop', 0],
        ['は', 'は', 'wa', '(topic)', 0],
        ['日曜日', 'にちようび', 'nichiyoubi', 'Sunday', 1],
        ['も', 'も', 'mo', 'also', 1],
        ['まだ', 'まだ', 'mada', 'still', 2],
        ['開いている', 'あいている', 'aiteiru', 'open', 2],
        ['でしょう', 'でしょう', 'deshou', 'I wonder', 3],
        ['か', 'か', 'ka', '(question)', 3],
      ],
    ),
    es: L(
      'Me pregunto si la tienda todavía abre los domingos.',
      'Myself I-ask if the shop still opens the Sundays.',
      [
        ['Me', '', '', 'myself', 0],
        ['pregunto', '', '', 'I ask', 0],
        ['si', '', '', 'whether', 1],
        ['la', '', '', 'the', 2],
        ['tienda', '', '', 'shop', 2],
        ['todavía', '', '', 'still', 3],
        ['abre', '', '', 'opens', 3],
        ['los', '', '', 'the', 4],
        ['domingos', '', '', 'Sundays', 4],
      ],
    ),
  },
  'I have been learning this language for about three months.': {
    ja: L(
      'この言語を三か月ほど勉強しています。',
      'This language (object) three-months about studying am.',
      [
        ['この', 'この', 'kono', 'this', 0],
        ['言語', 'げんご', 'gengo', 'language', 0],
        ['を', 'を', 'o', '(object)', 0],
        ['三か月', 'さんかげつ', 'sankagetsu', 'three months', 1],
        ['ほど', 'ほど', 'hodo', 'about', 1],
        ['勉強して', 'べんきょうして', 'benkyoushite', 'studying', 2],
        ['います', 'います', 'imasu', 'am', 2],
      ],
    ),
    es: L(
      'Llevo unos tres meses aprendiendo este idioma.',
      'I-have-been about three months learning this language.',
      [
        ['Llevo', '', '', 'I have been', 0],
        ['unos', '', '', 'about', 1],
        ['tres', '', '', 'three', 1],
        ['meses', '', '', 'months', 1],
        ['aprendiendo', '', '', 'learning', 2],
        ['este', '', '', 'this', 3],
        ['idioma', '', '', 'language', 3],
      ],
    ),
  },
  'The food was delicious, but it was a little too spicy for me.': {
    ja: L(
      '料理は美味しかったですが、私には少し辛すぎました。',
      'Food (topic) was-delicious but, me for a-little was-too-spicy.',
      [
        ['料理', 'りょうり', 'ryouri', 'food', 0],
        ['は', 'は', 'wa', '(topic)', 0],
        ['美味しかった', 'おいしかった', 'oishikatta', 'was delicious', 0],
        ['です', 'です', 'desu', 'is', 0],
        ['が', 'が', 'ga', 'but', 0],
        ['私', 'わたし', 'watashi', 'I', 1],
        ['には', 'には', 'niwa', 'for', 1],
        ['少し', 'すこし', 'sukoshi', 'a little', 2],
        ['辛すぎました', 'からすぎました', 'karasugimashita', 'was too spicy', 2],
      ],
    ),
    es: L(
      'La comida estaba deliciosa, pero era un poco demasiado picante para mí.',
      'The food was delicious, but was a little too spicy for me.',
      [
        ['La', '', '', 'the', 0],
        ['comida', '', '', 'food', 0],
        ['estaba', '', '', 'was', 0],
        ['deliciosa', '', '', 'delicious', 0],
        ['pero', '', '', 'but', 1],
        ['era', '', '', 'was', 1],
        ['un', '', '', 'a', 2],
        ['poco', '', '', 'little', 2],
        ['demasiado', '', '', 'too', 2],
        ['picante', '', '', 'spicy', 2],
        ['para', '', '', 'for', 3],
        ['mí', '', '', 'me', 3],
      ],
    ),
  },
}
/** Japanese and Spanish by hand, Italian from its own file; every entry has all three. */
export const LEX: Record<string, Record<LangCode, Lexed>> = Object.fromEntries(
  Object.entries(SPANISH_JAPANESE).map(([english, entry]) => {
    const it = ITALIAN[english]
    return [
      english,
      {
        ...entry,
        it: it
          ? L(
              it.natural,
              it.literal,
              it.rows.map(([w, m, c]): Row => [w, '', '', m, c]),
            )
          : undefined,
      },
    ]
  }),
) as Record<string, Record<LangCode, Lexed>>
// Typed text that is not in the lexicon falls back to this entry, with the English kept as typed.
export const FALLBACK_KEY = "I'd like a table by the window."
const FALLBACK = LEX[FALLBACK_KEY]!

export function build(english: string, lang: LangCode, { estimated = false } = {}) {
  const base = (LEX[english] ?? FALLBACK)[lang]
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
    voice_id: LANGUAGES[lang].pollyVoiceId,
    audio_mp3: MP3,
    ...b,
    ...over,
  }
}
