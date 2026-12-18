import { ApiError } from './errors.ts'
import type { AppDeps } from './app.ts'
import type { PhraseInsert, UserSession } from './services/db.ts'
import type { SpeechResult } from './services/speak.ts'
import { LANGUAGES, type LangCode } from '../shared/languages.ts'
import { alignTimings } from '../shared/align.ts'
import type { PhraseResult, Translation } from '../shared/types.ts'

const AUDIO_FAILED_WARNING =
  'The translation is ready, but the audio could not be made. Tap Retry audio to try again.'
export const HISTORY_FULL_MESSAGE =
  'History is full: delete some phrases to save new ones. Here is the result.'

export interface Pipeline {
  withAudio(english: string, lang: LangCode, translation: Translation): Promise<PhraseResult>
  /** Translate and speak one sentence; the caller has already paid for a slot. */
  runPipeline(english: string, lang: LangCode): Promise<PhraseResult>
  saveFor(session: UserSession | null, result: PhraseResult): Promise<void>
}

export function createPipeline(deps: AppDeps): Pipeline {
  /** Speech for a translation; a speech failure keeps the translation and flags the audio. */
  async function withAudio(
    english: string,
    lang: LangCode,
    translation: Translation,
  ): Promise<PhraseResult> {
    const base = {
      id: null,
      saved: false,
      target_lang: lang,
      english,
      natural: translation.natural,
      literal: translation.literal,
      gloss: translation.gloss,
    }
    let speech: SpeechResult
    try {
      speech = await deps.speak(translation.natural, lang)
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== 'speech_failed') throw err
      return {
        ...base,
        voice_id: LANGUAGES[lang].pollyVoiceId,
        audio_mp3: '',
        timings: null,
        audio_failed: true,
        warning: AUDIO_FAILED_WARNING,
      }
    }
    return {
      ...base,
      voice_id: speech.voiceId || LANGUAGES[lang].pollyVoiceId,
      audio_mp3: speech.audioBase64,
      timings: alignTimings(
        translation.natural,
        translation.gloss,
        speech.marks,
        speech.durationMs,
      ),
    }
  }

  async function runPipeline(english: string, lang: LangCode): Promise<PhraseResult> {
    return withAudio(english, lang, await deps.translate(english, lang))
  }

  /** A count that fails is treated as not full: RLS and the insert still decide. */
  async function historyIsFull(session: UserSession): Promise<boolean> {
    try {
      return (await session.countPhrases()) >= deps.config.maxSavedPhrases
    } catch {
      return false
    }
  }

  /** Saves a finished phrase to the signed-in user's history, or notes why it was not. */
  async function saveFor(session: UserSession | null, result: PhraseResult): Promise<void> {
    if (!session || result.audio_failed) return
    const row: PhraseInsert = {
      target_lang: result.target_lang,
      english: result.english,
      natural_text: result.natural,
      literal_text: result.literal,
      gloss: result.gloss,
      timings: result.timings,
      voice_id: result.voice_id,
      audio_mp3: result.audio_mp3,
    }
    if (await historyIsFull(session)) {
      result.warning = HISTORY_FULL_MESSAGE
      return
    }
    const saved = await session.insertPhrase(row)
    if (saved) {
      result.id = saved.id
      result.saved = true
    } else {
      result.warning = 'The phrase could not be saved to your history, but here is the result.'
    }
  }

  return { withAudio, runPipeline, saveFor }
}
