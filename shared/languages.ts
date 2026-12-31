export type LangCode = 'ja' | 'es' | 'it'

export interface LanguageConfig {
  code: LangCode
  label: string
  /** The language's own name, for the header toggle. */
  nativeLabel: string
  bcp47: string
  pollyLanguageCode: string
  pollyVoiceId: string
  /** Whether the gloss carries a kana reading and romaji. */
  hasReadings: boolean
  /** Extra register guidance for the model prompts, when the language needs more than "polite-neutral". */
  registerNote?: string
}

export const LANGUAGES: Record<LangCode, LanguageConfig> = {
  ja: {
    code: 'ja',
    label: 'Japanese',
    nativeLabel: '日本語',
    bcp47: 'ja-JP',
    pollyLanguageCode: 'ja-JP',
    pollyVoiceId: 'Kazuha',
    hasReadings: true,
    registerNote:
      "Use です and ます. Leave out 私 and あなた when the sentence is clear without them. Use plain words for the speaker's own family (息子, 母) and honorific ones (息子さん, お母さん) only for someone else's. Use the verb Japanese people use for the event, not a word-for-word one.",
  },
  es: {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español',
    bcp47: 'es-US',
    pollyLanguageCode: 'es-US',
    pollyVoiceId: 'Lupe',
    hasReadings: false,
    registerNote:
      'Use usted with strangers, staff and in shops, and tú with friends and family. Prefer the everyday word over a bookish one.',
  },
  it: {
    code: 'it',
    label: 'Italian',
    nativeLabel: 'Italiano',
    bcp47: 'it-IT',
    pollyLanguageCode: 'it-IT',
    pollyVoiceId: 'Bianca',
    hasReadings: false,
    registerNote:
      "Use the polite Lei with strangers and in shops, drop subject pronouns the way people do, and prefer the everyday word over a bookish one. When a form depends on the speaker's gender, use the masculine and give the feminine in the gloss meaning.",
  },
}

export const LANG_CODES = Object.keys(LANGUAGES) as LangCode[]

export function isLangCode(value: unknown): value is LangCode {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value)
}

export const MAX_ENGLISH_CHARS = 300
export const MAX_RECORD_SECONDS = 15
/** The longest sentence that can be spoken, and what may come with it. */
export const MAX_NATURAL_CHARS = 600
export const MAX_LITERAL_CHARS = 1200
export const MAX_GLOSS_ENTRIES = 100
