export const SAME_TEXT_HINT = 'Edit the sentence to translate again.'

/** The text and language of the last successful translation in this session. */
export interface LastTranslation {
  text: string
  lang: string
}

/** Whether the typed text is the sentence that was just translated into the same language. */
export function isRepeat(text: string, lang: string, last: LastTranslation | null): boolean {
  return last !== null && last.lang === lang && last.text === text.trim()
}

/** Translate needs real text that differs, after trim, from the last translation. */
export function canTranslate(
  text: string,
  lang: string,
  last: LastTranslation | null,
  busy: boolean,
): boolean {
  return !busy && text.trim() !== '' && !isRepeat(text, lang, last)
}
