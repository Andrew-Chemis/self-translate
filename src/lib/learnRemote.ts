import type { Part, PhrasePart } from '../../shared/parts.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { backend } from './backend.ts'
import { friendlyMessage } from './errors.ts'
import type { PartState } from './fsrs.ts'
import type {
  AttemptRecord,
  DeckPhrase,
  LearnStore,
  PartRecord,
  ProofRecord,
  SessionRecord,
} from './learnTypes.ts'
import { fetchAudio, rowTimings, rowTranslation } from './phrases.ts'

const STATE_COLUMNS =
  'part_id, stability, difficulty, due_at, reps, lapses, state, learning_steps, scheduled_days, last_review_at'
const PART_COLUMNS = 'id, lang, kind, surface, reading, meaning'
const PHRASE_COLUMNS =
  'id, target_lang, english, natural_text, literal_text, gloss, timings, voice_id, practice_again, created_at, last_practiced_at, practice_count, interval_days, next_review_at'
const MAX_REGISTERED_PARTS = 400
const MAX_PART_LINKS = 400

function check<T>(what: string, res: { data: unknown; error: { message?: string } | null }): T {
  if (res.error) throw new Error(`${what}. ${friendlyMessage(res.error)}`)
  return (res.data ?? []) as T
}

const asDeck = (row: PhraseRow): DeckPhrase => ({
  key: row.id,
  lang: row.target_lang,
  english: row.english,
  translation: rowTranslation(row),
  timings: rowTimings(row),
  getAudio: () => fetchAudio(row.id),
})

/** The signed-in learner's progress, in the account's tables through the Data API under RLS. */
export function createRemoteStore(): LearnStore {
  const registered = new Set<string>()

  const register = async (key: string, parts: PhrasePart[]) => {
    if (registered.has(key)) return
    const body = parts.slice(0, MAX_REGISTERED_PARTS).map((p) => ({
      id: p.id,
      lang: p.lang,
      kind: p.kind,
      surface: p.surface,
      position: p.position,
    }))
    check(
      'Could not save your progress',
      await backend().rpc('register_phrase_parts', { p_phrase_id: key, p_parts: body }),
    )
    registered.add(key)
  }

  return {
    async states(ids) {
      if (ids.length === 0) return new Map()
      const rows = check<PartState[]>(
        'Could not load your progress',
        await backend().from('learner_parts').select(STATE_COLUMNS).in('part_id', ids),
      )
      return new Map(rows.map((r) => [r.part_id, r]))
    },
    async due(lang, now, limit) {
      const rows = check<Array<PartState & { parts: Part | Part[] }>>(
        'Could not load your progress',
        await backend()
          .from('learner_parts')
          .select(`${STATE_COLUMNS}, parts!inner(${PART_COLUMNS})`)
          .eq('parts.lang', lang)
          .lte('due_at', now.toISOString())
          .order('lapses', { ascending: false })
          .order('due_at', { ascending: true })
          .limit(limit),
      )
      // A to-one embed arrives as an object; a list is accepted too.
      return rows.map(({ parts, ...state }): PartRecord => ({
        part: Array.isArray(parts) ? (parts[0] as Part) : parts,
        state,
      }))
    },
    async dueCount(lang, now) {
      const res = await backend()
        .from('learner_parts')
        .select('part_id, parts!inner(lang, phrase_parts!inner(phrase_id))', {
          count: 'exact',
          head: true,
        })
        .eq('parts.lang', lang)
        .lte('due_at', now.toISOString())
      if (res.error) throw new Error(`Could not load your progress. ${friendlyMessage(res.error)}`)
      return res.count ?? 0
    },
    async saveReviews(_parts, states, phrase) {
      if (phrase) await register(phrase.key, phrase.parts)
      if (states.length === 0) return
      check(
        'Could not save your progress',
        await backend().rpc('save_part_states', { p_states: states }),
      )
    },
    async addAttempt(a) {
      const phraseId = a.phrase_key && /^[0-9a-f-]{36}$/i.test(a.phrase_key) ? a.phrase_key : null
      check(
        'Could not save your attempt',
        await backend().from('attempts').insert({
          phrase_id: phraseId,
          lang: a.lang,
          mode: a.mode,
          match_percent: a.match_percent,
          missed_part_ids: a.missed_part_ids,
        }),
      )
    },
    async attempts(since, lang) {
      const rows = check<Array<AttemptRecord & { phrase_id: string | null }>>(
        'Could not load your attempts',
        await backend()
          .from('attempts')
          .select('phrase_id, lang, mode, match_percent, missed_part_ids, created_at')
          .eq('lang', lang)
          .gte('created_at', since)
          .order('created_at', { ascending: true })
          .limit(500),
      )
      return rows.map((r): AttemptRecord => ({
        phrase_key: r.phrase_id,
        lang: r.lang,
        mode: r.mode,
        match_percent: r.match_percent,
        missed_part_ids: r.missed_part_ids,
        created_at: r.created_at,
      }))
    },
    async phraseForParts(lang, ids) {
      if (ids.length === 0) return new Map()
      const rows = check<Array<{ part_id: string; phrases: PhraseRow | PhraseRow[] }>>(
        'Could not load your phrases',
        await backend()
          .from('phrase_parts')
          .select(`part_id, phrases!inner(${PHRASE_COLUMNS})`)
          .in('part_id', ids)
          .eq('phrases.target_lang', lang)
          .limit(MAX_PART_LINKS),
      )
      const newest = new Map<string, PhraseRow>()
      for (const { part_id, phrases } of rows) {
        const phrase = Array.isArray(phrases) ? phrases[0] : phrases
        const best = newest.get(part_id)
        if (phrase && (!best || phrase.created_at > best.created_at)) newest.set(part_id, phrase)
      }
      return new Map([...newest].map(([id, row]) => [id, asDeck(row)]))
    },
    async remember() {
      // Saved phrases are already in the account.
    },
    async session(day) {
      const rows = check<SessionRecord[]>(
        'Could not load your session',
        await backend()
          .from('daily_sessions')
          .select('day, planned, done, seconds, finished')
          .eq('day', day)
          .limit(1),
      )
      return rows[0] ?? null
    },
    async saveSession(s) {
      check(
        'Could not save your session',
        await backend().rpc('save_daily_session', {
          p_day: s.day,
          p_planned: s.planned,
          p_done: s.done,
          p_seconds: s.seconds,
          p_finished: s.finished,
        }),
      )
    },
    async finishedDays() {
      const rows = check<Array<{ day: string }>>(
        'Could not load your streak',
        await backend()
          .from('daily_sessions')
          .select('day')
          .eq('finished', true)
          .order('day', { ascending: false })
          .limit(400),
      )
      return rows.map((r) => r.day)
    },
    async addProof(p) {
      check('Could not save your proof', await backend().from('proofs').insert(p))
    },
    async recentProofs(lang, limit) {
      return check<ProofRecord[]>(
        'Could not load your proof',
        await backend()
          .from('proofs')
          .select('lang, week_start, scenario, turns, score, retest_at, created_at')
          .eq('lang', lang)
          .order('created_at', { ascending: false })
          .limit(limit),
      )
    },
    async recentPhrases(lang, limit) {
      const rows = check<PhraseRow[]>(
        'Could not load your phrases',
        await backend()
          .from('phrases')
          .select(PHRASE_COLUMNS)
          .eq('target_lang', lang)
          .order('created_at', { ascending: false })
          .limit(limit),
      )
      return rows.map(asDeck)
    },
  }
}
