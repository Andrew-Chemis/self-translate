export type LangCode = 'ja' | 'es'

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
  examples: string[]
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
    examples: [
      'Could you tell me where the nearest station is?',
      'I would like to try the dish you recommended.',
      'It has been raining all day, so I stayed home.',
    ],
  },
  es: {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español',
    bcp47: 'es-US',
    pollyLanguageCode: 'es-US',
    pollyVoiceId: 'Lupe',
    hasReadings: false,
    examples: [
      'Could you tell me where the nearest station is?',
      'I would like to try the dish you recommended.',
      'It has been raining all day, so I stayed home.',
    ],
  },
}

export const LANG_CODES = Object.keys(LANGUAGES) as LangCode[]

export function isLangCode(value: unknown): value is LangCode {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value)
}

export const MAX_ENGLISH_CHARS = 300
export const MAX_RECORD_SECONDS = 15
