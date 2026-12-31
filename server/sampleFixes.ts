import type { LangCode } from '../shared/languages.ts'
import type { GlossEntry, Translation } from '../shared/types.ts'

/**
 * Sample translations corrected by hand. Samples are generated once and stored, so better prompts
 * never reach them; a stored one that differs from its entry here is replaced on its next request.
 */

const ja = (
  word: string,
  reading: string,
  romaji: string,
  meaning: string,
  chunk: number,
): GlossEntry => ({ word, reading, romaji, meaning, chunk })

const latin = (word: string, meaning: string, chunk: number): GlossEntry => ({
  word,
  reading: '',
  romaji: '',
  meaning,
  chunk,
})

const SAMPLE_FIXES: Record<LangCode, Record<string, Translation>> = {
  ja: {
    'b-water-please': {
      natural: '水をください。',
      literal: 'Water please-give.',
      gloss: [
        ja('水', 'みず', 'mizu', 'water', 0),
        ja('を', 'を', 'o', '(object marker)', 0),
        ja('ください', 'ください', 'kudasai', 'please give', 1),
      ],
    },
    'b-i-am-hungry': {
      natural: 'お腹がすいています。',
      literal: 'Stomach is-empty.',
      gloss: [
        ja('お腹', 'おなか', 'onaka', 'stomach', 0),
        ja('が', 'が', 'ga', '(subject marker)', 0),
        ja('すいて', 'すいて', 'suite', 'empty', 1),
        ja('います', 'います', 'imasu', 'is (right now)', 1),
      ],
    },
    'e-check-please': {
      natural: 'お会計をお願いします。',
      literal: 'Check please.',
      gloss: [
        ja('お会計', 'おかいけい', 'okaikei', 'check (bill)', 0),
        ja('を', 'を', 'o', '(object marker)', 0),
        ja('お願いします', 'おねがいします', 'onegaishimasu', 'please', 1),
      ],
    },
    'e-wifi-password': {
      natural: 'Wi-Fiのパスワードは何ですか？',
      literal: "Wi-Fi's password what is?",
      gloss: [
        ja('Wi-Fi', 'ワイファイ', 'waifai', 'Wi-Fi', 0),
        ja('の', 'の', 'no', 'of', 0),
        ja('パスワード', 'パスワード', 'pasuwādo', 'password', 1),
        ja('は', 'は', 'wa', '(topic marker)', 1),
        ja('何', 'なん', 'nan', 'what', 2),
        ja('ですか', 'ですか', 'desu ka', 'is it?', 2),
      ],
    },
    'e-no-onions': {
      natural: '玉ねぎ抜きのスープをお願いします。',
      literal: 'Onion-without soup please.',
      gloss: [
        ja('玉ねぎ', 'たまねぎ', 'tamanegi', 'onion', 0),
        ja('抜き', 'ぬき', 'nuki', 'without', 0),
        ja('の', 'の', 'no', '(links to the noun)', 0),
        ja('スープ', 'スープ', 'sūpu', 'soup', 1),
        ja('を', 'を', 'o', '(object marker)', 1),
        ja('お願いします', 'おねがいします', 'onegaishimasu', 'please', 2),
      ],
    },
    'e-what-time-open': {
      natural: '博物館は何時に開きますか？',
      literal: 'Museum what-time at opens?',
      gloss: [
        ja('博物館', 'はくぶつかん', 'hakubutsukan', 'museum', 0),
        ja('は', 'は', 'wa', '(topic marker)', 0),
        ja('何時', 'なんじ', 'nanji', 'what time', 1),
        ja('に', 'に', 'ni', 'at', 1),
        ja('開きます', 'あきます', 'akimasu', 'opens', 2),
        ja('か', 'か', 'ka', '(question marker)', 2),
      ],
    },
    'e-speak-slowly': {
      natural: 'もう少しゆっくり話していただけますか？',
      literal: 'A-little more slowly speaking could-I-have-you-do?',
      gloss: [
        ja('もう', 'もう', 'mō', 'more', 0),
        ja('少し', 'すこし', 'sukoshi', 'a little', 0),
        ja('ゆっくり', 'ゆっくり', 'yukkuri', 'slowly', 1),
        ja('話して', 'はなして', 'hanashite', 'speak', 2),
        ja('いただけますか', 'いただけますか', 'itadakemasu ka', 'could you (for me)', 2),
      ],
    },
    'e-lost-my-bag': {
      natural: '電車でカバンを落とした気がします。',
      literal: 'Train on bag dropped feeling there-is.',
      gloss: [
        ja('電車', 'でんしゃ', 'densha', 'train', 0),
        ja('で', 'で', 'de', 'on', 0),
        ja('カバン', 'カバン', 'kaban', 'bag', 1),
        ja('を', 'を', 'o', '(object marker)', 1),
        ja('落とした', 'おとした', 'otoshita', 'dropped', 2),
        ja('気', 'き', 'ki', 'feeling', 3),
        ja('が', 'が', 'ga', '(subject marker)', 3),
        ja('します', 'します', 'shimasu', 'have (気がします: I have a feeling)', 3),
      ],
    },
    'c-been-learning': {
      natural: 'この言語を3か月くらい勉強しています。',
      literal: 'This language three-months about am-studying.',
      gloss: [
        ja('この', 'この', 'kono', 'this', 0),
        ja('言語', 'げんご', 'gengo', 'language', 0),
        ja('を', 'を', 'o', '(object marker)', 0),
        ja('3か月', 'さんかげつ', 'sankagetsu', 'three months', 1),
        ja('くらい', 'くらい', 'kurai', 'about', 1),
        ja('勉強して', 'べんきょうして', 'benkyō shite', 'studying', 2),
        ja('います', 'います', 'imasu', 'have been (ongoing)', 2),
      ],
    },
    'c-nearest-station': {
      natural: '一番近い駅はどこか教えていただけますか？',
      literal: 'Most near station where telling could-I-have-you-do?',
      gloss: [
        ja('一番', 'いちばん', 'ichiban', 'most', 0),
        ja('近い', 'ちかい', 'chikai', 'near', 0),
        ja('駅', 'えき', 'eki', 'station', 1),
        ja('は', 'は', 'wa', '(topic marker)', 1),
        ja('どこ', 'どこ', 'doko', 'where', 2),
        ja('か', 'か', 'ka', '(question marker)', 2),
        ja('教えて', 'おしえて', 'oshiete', 'tell', 3),
        ja('いただけますか', 'いただけますか', 'itadakemasu ka', 'could you (for me)', 3),
      ],
    },
    'c-rained-all-day': {
      natural: '一日中雨が降っていたので、家にいました。',
      literal: 'All-day rain was-falling because, home at was.',
      gloss: [
        ja('一日中', 'いちにちじゅう', 'ichinichijū', 'all day', 0),
        ja('雨', 'あめ', 'ame', 'rain', 1),
        ja('が', 'が', 'ga', '(subject marker)', 1),
        ja('降って', 'ふって', 'futte', 'falling', 1),
        ja('いた', 'いた', 'ita', 'was', 1),
        ja('ので', 'ので', 'node', 'so, because', 2),
        ja('家', 'いえ', 'ie', 'home', 3),
        ja('に', 'に', 'ni', 'at', 3),
        ja('いました', 'いました', 'imashita', 'was (stayed)', 3),
      ],
    },
    'c-recommended-dish': {
      natural: 'おすすめの料理を食べてみたいです。',
      literal: 'Recommended dish would-like-to-try-eating.',
      gloss: [
        ja('おすすめ', 'おすすめ', 'osusume', 'recommendation', 0),
        ja('の', 'の', 'no', '(links to the noun)', 0),
        ja('料理', 'りょうり', 'ryōri', 'dish', 1),
        ja('を', 'を', 'o', '(object marker)', 1),
        ja('食べて', 'たべて', 'tabete', 'eat', 2),
        ja('みたいです', 'みたいです', 'mitai desu', 'would like to try', 2),
      ],
    },
    'c-too-spicy': {
      natural: '料理はおいしかったですが、私には少し辛すぎました。',
      literal: 'Food was-delicious but, for-me a-little was-too-spicy.',
      gloss: [
        ja('料理', 'りょうり', 'ryōri', 'food', 0),
        ja('は', 'は', 'wa', '(topic marker)', 0),
        ja('おいしかった', 'おいしかった', 'oishikatta', 'was delicious', 1),
        ja('です', 'です', 'desu', '(polite ending)', 1),
        ja('が', 'が', 'ga', 'but', 1),
        ja('私', 'わたし', 'watashi', 'me', 2),
        ja('に', 'に', 'ni', 'for', 2),
        ja('は', 'は', 'wa', '(contrast marker)', 2),
        ja('少し', 'すこし', 'sukoshi', 'a little', 3),
        ja('辛すぎました', 'からすぎました', 'karasugimashita', 'was too spicy', 3),
      ],
    },
  },
  es: {
    'b-good-morning': {
      natural: 'Buenos días.',
      literal: 'Good days.',
      gloss: [latin('Buenos', 'good', 0), latin('días', 'days', 0)],
    },
    'b-water-please': {
      natural: 'Agua, por favor.',
      literal: 'Water, for favor.',
      gloss: [
        latin('Agua', 'water', 0),
        latin('por', 'for', 1),
        latin('favor', 'favor (por favor: please)', 1),
      ],
    },
    'e-card-accepted': {
      natural: '¿Aceptan tarjetas de crédito?',
      literal: 'Do-you-accept cards of credit?',
      gloss: [
        latin('Aceptan', 'do you accept', 0),
        latin('tarjetas', 'cards', 1),
        latin('de', 'of', 1),
        latin('crédito', 'credit', 1),
      ],
    },
    'e-speak-slowly': {
      natural: '¿Podría hablar un poco más despacio, por favor?',
      literal: 'Could-you speak a little more slowly, please?',
      gloss: [
        latin('Podría', 'could you (polite)', 0),
        latin('hablar', 'speak', 0),
        latin('un', 'a', 1),
        latin('poco', 'little', 1),
        latin('más', 'more', 1),
        latin('despacio', 'slowly', 1),
        latin('por', 'for', 2),
        latin('favor', 'favor (por favor: please)', 2),
      ],
    },
    'c-nearest-station': {
      natural: '¿Podría decirme dónde está la estación más cercana?',
      literal: 'Could-you tell-me where is the station most near?',
      gloss: [
        latin('Podría', 'could you (polite)', 0),
        latin('decirme', 'tell me', 0),
        latin('dónde', 'where', 1),
        latin('está', 'is', 1),
        latin('la', 'the', 2),
        latin('estación', 'station', 2),
        latin('más', 'most', 3),
        latin('cercana', 'near', 3),
      ],
    },
    'c-recommended-dish': {
      natural: 'Me gustaría probar el plato que me recomendó.',
      literal: 'To-me would-please to-try the dish that to-me you-recommended.',
      gloss: [
        latin('Me', 'to me', 0),
        latin('gustaría', 'would be pleasing (I would like)', 0),
        latin('probar', 'to try', 1),
        latin('el', 'the', 2),
        latin('plato', 'dish', 2),
        latin('que', 'that', 3),
        latin('me', 'to me', 3),
        latin('recomendó', 'you recommended (polite)', 3),
      ],
    },
  },
  it: {
    'e-speak-slowly': {
      natural: "Può parlare un po' più lentamente?",
      literal: 'Can-you speak a bit more slowly?',
      gloss: [
        latin('Può', 'can you (polite)', 0),
        latin('parlare', 'speak', 0),
        latin('un', 'a', 1),
        latin("po'", 'bit', 1),
        latin('più', 'more', 2),
        latin('lentamente', 'slowly', 2),
      ],
    },
    'e-bus-stop': {
      natural: 'Questo autobus va in centro?',
      literal: 'This bus goes in center?',
      gloss: [
        latin('Questo', 'this', 0),
        latin('autobus', 'bus', 0),
        latin('va', 'goes', 1),
        latin('in', 'to', 2),
        latin('centro', 'the city center', 2),
      ],
    },
  },
}

export const sampleFix = (lang: LangCode, phraseId: string): Translation | undefined =>
  SAMPLE_FIXES[lang][phraseId]

/** Field by field, because the database reorders the keys of what it stores. */
export function matchesFix(stored: Translation, fix: Translation): boolean {
  return (
    stored.natural === fix.natural &&
    stored.literal === fix.literal &&
    stored.gloss.length === fix.gloss.length &&
    fix.gloss.every((want, i) => {
      const have = stored.gloss[i]
      return (
        have?.word === want.word &&
        have.reading === want.reading &&
        have.romaji === want.romaji &&
        have.meaning === want.meaning &&
        have.chunk === want.chunk
      )
    })
  )
}
