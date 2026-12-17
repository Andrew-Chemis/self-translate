import type { LangCode } from '../../shared/languages.ts'
import { normalizeChunks } from '../../shared/align.ts'
import type { PhraseResult, PhraseRow, Translation } from '../../shared/types.ts'
import { backend } from './backend.ts'
import { friendlyMessage } from './errors.ts'
import { nextReview, weekDots, type Grade, type Review } from './review.ts'

const LIST_COLUMNS =
  'id, target_lang, english, natural_text, literal_text, gloss, timings, voice_id, practice_again, created_at, last_practiced_at, practice_count, interval_days, next_review_at'

function fail(what: string, error: { message?: string } | null): never {
  throw new Error(`${what}. ${friendlyMessage(error)}`)
}

export const PAGE_SIZE = 50

export interface ListOptions {
  offset: number
  practiceAgainOnly: boolean
  lang: LangCode | 'all'
  /** ISO time: only phrases that are flagged or whose review date has come. */
  dueAt?: string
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
/** The PostgREST filter for "flagged, or due by this time". */
export function dueFilter(dueAt: string): string {
  return `practice_again.eq.true,next_review_at.lte.${dueAt}`
}

export async function listPhrases(opts: ListOptions): Promise<PhrasePage> {
  let query = backend().from('phrases').select(LIST_COLUMNS)
  if (opts.practiceAgainOnly) query = query.eq('practice_again', true)
  if (opts.lang !== 'all') query = query.eq('target_lang', opts.lang)
  if (opts.dueAt) query = query.or(dueFilter(opts.dueAt))
  const ordered = opts.dueAt
    ? query.order('next_review_at', { ascending: true, nullsFirst: true })
    : query
  const { data, error } = await ordered
    .order('created_at', { ascending: Boolean(opts.dueAt) })
    .order('id', { ascending: Boolean(opts.dueAt) })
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

/** Counts one practice: bumps practice_count and last_practiced_at in one atomic step. */
export async function recordPractice(id: string): Promise<void> {
  const { error } = await backend().rpc('record_practice', { p_id: id })
  if (error) fail('Could not update the phrase', error)
}

/** Raises the phrase's best match; it never lowers it. Signed-in users only. */
export async function recordMatch(id: string, percent: number): Promise<void> {
  const value = Math.min(100, Math.max(0, Math.round(percent)))
  const { error } = await backend().rpc('record_match', { p_id: id, p_percent: value })
  if (error) fail('Could not save your match', error)
}

export async function markPracticed(id: string): Promise<string> {
  await recordPractice(id)
  return new Date().toISOString()
}

export interface Graded extends Review {
  practice_again: boolean
  last_practiced_at: string
}

/** Ends a phrase in a practice session: Again or Got it sets the next review. Got it unflags. */
export async function gradePhrase(
  row: Pick<PhraseRow, 'id' | 'interval_days' | 'practice_again'>,
  grade: Grade,
  now: Date = new Date(),
): Promise<Graded> {
  const review = nextReview(grade, row.interval_days, now)
  const patch: Graded = {
    ...review,
    practice_again: grade === 'got-it' ? false : row.practice_again,
    last_practiced_at: now.toISOString(),
  }
  const { error } = await backend().from('phrases').update(patch).eq('id', row.id)
  if (error) fail('Could not save your answer', error)
  return patch
}

/** Grades a saved phrase from its stored interval, for callers that hold only the id. */
export async function gradePhraseById(id: string, grade: Grade, now: Date = new Date()) {
  const { data, error } = await backend()
    .from('phrases')
    .select('id, interval_days, practice_again')
    .eq('id', id)
    .single()
  if (error || !data) fail('Could not save your answer', error)
  return gradePhrase(
    data as unknown as Pick<PhraseRow, 'id' | 'interval_days' | 'practice_again'>,
    grade,
    now,
  )
}

export interface Progress {
  total: number
  due: number
  /** Practice days over the last seven, oldest first, from each phrase's last practice. */
  week: boolean[]
}

export async function loadProgress(lang: LangCode, now: Date = new Date()): Promise<Progress> {
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).toISOString()
  const base = () =>
    backend().from('phrases').select('id', { count: 'exact', head: true }).eq('target_lang', lang)
  const [total, due, recent] = await Promise.all([
    base(),
    base().or(dueFilter(now.toISOString())),
    backend()
      .from('phrases')
      .select('last_practiced_at')
      .eq('target_lang', lang)
      .gte('last_practiced_at', since)
      .limit(1000),
  ])
  for (const res of [total, due, recent])
    if (res.error) fail('Could not load your progress', res.error)
  const dates = ((recent.data ?? []) as unknown as Array<{ last_practiced_at: string }>).map(
    (r) => r.last_practiced_at,
  )
  return { total: total.count ?? 0, due: due.count ?? 0, week: weekDots(dates, now) }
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
      ...r.gloss.map((g) => `${g.word} ${g.reading ?? ''} ${g.meaning} ${g.romaji ?? ''}`),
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
