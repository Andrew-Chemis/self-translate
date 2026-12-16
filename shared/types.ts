import type { LangCode } from './languages.ts'

export interface GlossEntry {
  word: string
  reading: string
  romaji: string
  meaning: string
}

export interface Translation {
  natural: string
  literal: string
  gloss: GlossEntry[]
}

export interface PhraseResult extends Translation {
  /** Null when the phrase was not saved (anonymous try-it, or a failed save). */
  id: string | null
  saved: boolean
  warning?: string
  target_lang: LangCode
  english: string
  voice_id: string
  /** Base64-encoded MP3. */
  audio_mp3: string
}

export interface PhraseRow {
  id: string
  natural_text: string
  literal_text: string
  gloss: GlossEntry[]
  target_lang: LangCode
  english: string
  voice_id: string
  practice_again: boolean
  created_at: string
  last_practiced_at: string | null
}

export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'cap_user'
  | 'cap_total'
  | 'cap_anonymous'
  | 'refused'
  | 'translate_failed'
  | 'speech_failed'
  | 'transcribe_unavailable'
  | 'internal'

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string }
}

export interface BackendConfig {
  url: string
  publishableKey: string
}

export interface UsageSummary {
  used: number
  limit: number
  remaining: number
}
