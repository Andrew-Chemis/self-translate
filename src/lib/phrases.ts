import type { LangCode } from '../../shared/languages.ts'
import { normalizeChunks } from '../../shared/align.ts'
import type { PhraseResult, PhraseRow, Translation } from '../../shared/types.ts'
import { backend } from './backend.ts'

const LIST_COLUMNS =
  'id, target_lang, english, natural_text, literal_text, gloss, timings, voice_id, practice_again, created_at, last_practiced_at'

function fail(what: string, error: { message?: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? 'unknown error'}`)
}

export const PAGE_SIZE = 50

export interface ListOptions {
  offset: number
  practiceAgainOnly: boolean
  lang: LangCode | 'all'
}

export interface PhrasePage {
  rows: PhraseRow[]
  hasMore: boolean
}

/** One extra row is requested to learn whether another page exists. */
export function splitPage(fetched: PhraseRow[], limit: number = PAGE_SIZE): PhrasePage {
  return { rows: fetched.slice(0, limit), hasMore: fetched.length > limit }
}

/** The practice-again and language filters run in the database so every page honours them. */
export async function listPhrases(opts: ListOptions): Promise<PhrasePage> {
  let query = backend().from('phrases').select(LIST_COLUMNS)
  if (opts.practiceAgainOnly) query = query.eq('practice_again', true)
  if (opts.lang !== 'all') query = query.eq('target_lang', opts.lang)
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(opts.offset, opts.offset + PAGE_SIZE)
  if (error) fail('Could not load your history', error)
  return splitPage((data ?? []) as unknown as PhraseRow[])
}

export async function fetchAudio(id: string): Promise<string> {
  const { data, error } = await backend().from('phrases').select('audio_mp3').eq('id', id).single()
  if (error || !data) fail('Could not load the audio', error)
  return (data as unknown as { audio_mp3: string }).audio_mp3
}

export async function setPracticeAgain(id: string, value: boolean): Promise<void> {
  const { error } = await backend().from('phrases').update({ practice_again: value }).eq('id', id)
  if (error) fail('Could not update the phrase', error)
}

export async function markPracticed(id: string): Promise<string> {
  const now = new Date().toISOString()
  const { error } = await backend().from('phrases').update({ last_practiced_at: now }).eq('id', id)
  if (error) fail('Could not update the phrase', error)
  return now
}

export async function deletePhrase(id: string): Promise<void> {
  const { error } = await backend().from('phrases').delete().eq('id', id)
  if (error) fail('Could not delete the phrase', error)
}

export function rowTranslation(row: PhraseRow): Translation {
  return {
    natural: row.natural_text,
    literal: row.literal_text,
    gloss: normalizeChunks(row.gloss),
  }
}

/** Timings only count when they still line up with the gloss they were made for. */
export function rowTimings(row: PhraseRow): PhraseRow['timings'] {
  const t = row.timings
  return t && t.words.length === row.gloss.length ? t : null
}

export function resultTranslation(result: PhraseResult): Translation {
  return { natural: result.natural, literal: result.literal, gloss: result.gloss }
}

export interface HistoryFilter {
  query: string
  practiceAgainOnly: boolean
  lang: LangCode | 'all'
}

export function filterPhrases(rows: PhraseRow[], filter: HistoryFilter): PhraseRow[] {
  const q = filter.query.trim().toLowerCase()
  return rows.filter((r) => {
    if (filter.practiceAgainOnly && !r.practice_again) return false
    if (filter.lang !== 'all' && r.target_lang !== filter.lang) return false
    if (!q) return true
    return [
      r.english,
      r.natural_text,
      r.literal_text,
      ...r.gloss.map((g) => `${g.word} ${g.meaning} ${g.romaji}`),
    ]
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
}

export const NO_SPEECH_MESSAGE =
  "We didn't catch anything. Try again closer to the microphone, or type the sentence."

/** What to show when a recording ends: the transcript to edit, or why there is none. */
export function transcriptOutcome(finalText: string): { text: string; error: string } {
  const text = finalText.trim()
  return text ? { text, error: '' } : { text: '', error: NO_SPEECH_MESSAGE }
}
