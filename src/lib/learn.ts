import { localDay } from '../../shared/dates.ts'
import type { LangCode } from '../../shared/languages.ts'
import { attemptParts, partsOfPhrase, type Part } from '../../shared/parts.ts'
import type { MatchTarget } from '../../shared/match.ts'
import type { TurnSource } from '../../shared/proof.ts'
import { reviewPart, type Outcome, type PartState } from './fsrs.ts'
import { createLocalStore } from './learnLocal.ts'
import { createRemoteStore } from './learnRemote.ts'
import type { AttemptMode, DeckPhrase, LearnStore, SessionRecord } from './learnTypes.ts'

let local: LearnStore | undefined
let remote: LearnStore | undefined

/** The device's store for a visitor, the account's for a signed-in learner. */
export function learnStore(anonymous: boolean): LearnStore {
  if (anonymous) return (local ??= createLocalStore())
  return (remote ??= createRemoteStore())
}

interface Reviewed {
  part: Part
  outcome: Outcome
}

interface RecordInput {
  lang: LangCode
  mode: AttemptMode
  /** A sample phrase's id, a saved phrase's uuid, or null. */
  phraseKey: string | null
  translation?: MatchTarget
  matchPercent: number | null
  reviewed: Reviewed[]
  now: Date
}

export interface Recorded {
  /** The parts rated as missed. */
  missed: Part[]
  /** The reviewed part that comes back soonest (a missed one if any), or null when none was rated. */
  nextDue: { partId: string; at: string } | null
}

/** Saves one attempt and the new review state of each part it touched, right away. */
async function recordAttempt(store: LearnStore, input: RecordInput): Promise<Recorded> {
  const { reviewed, now } = input
  const planWasEmpty =
    (input.mode === 'full' || input.mode === 'drill') &&
    (await store.due(input.lang, now, 1)).length === 0
  const before = await store.states(reviewed.map((r) => r.part.id))
  const states: PartState[] = reviewed.map((r) =>
    reviewPart(r.part.id, before.get(r.part.id) ?? null, r.outcome, now),
  )
  const phrase =
    input.phraseKey && input.translation
      ? { key: input.phraseKey, parts: partsOfPhrase(input.lang, input.translation) }
      : null
  await store.saveReviews(
    reviewed.map((r) => r.part),
    states,
    phrase,
  )
  await store.addAttempt({
    phrase_key: input.phraseKey,
    lang: input.lang,
    mode: input.mode,
    match_percent: input.matchPercent,
    missed_part_ids: reviewed.filter((r) => r.outcome === 'again').map((r) => r.part.id),
    created_at: now.toISOString(),
  })
  if (planWasEmpty) await countEmptyDay(store, now)
  const missed = states.filter((_, i) => reviewed[i]?.outcome === 'again')
  return {
    missed: reviewed.filter((r) => r.outcome === 'again').map((r) => r.part),
    nextDue: soonest(missed.length > 0 ? missed : states),
  }
}

/**
 * With nothing due there is no session to run, so one full try or drill that day counts as the
 * day's finished session. A day that already has a session is left as it is.
 */
async function countEmptyDay(store: LearnStore, now: Date): Promise<void> {
  const day = localDay(now)
  if (await store.session(day)) return
  await store.saveSession({ day, planned: 0, done: 1, seconds: 0, finished: true })
}

/**
 * A whole-phrase try: a part heard is Good, a part missed is Again. Parts drilled since the last
 * try were rated Hard when the drill passed, so they are not rated twice.
 */
export function recordFullAttempt(
  store: LearnStore,
  input: {
    lang: LangCode
    phraseKey: string
    translation: MatchTarget
    transcript: string
    matchPercent: number
    drilled?: ReadonlySet<string>
    /** Typed or assembled text: only its words are rated, never its sounds. */
    typed?: boolean
    /** Built from a word bank: the pieces were handed over, so a heard word is only Hard. */
    assembled?: boolean
    /** The meaning was right in other words: words the answer did without are not misses. */
    accepted?: boolean
    now?: Date
  },
): Promise<Recorded> {
  const { parts, missedIds } = attemptParts(input.lang, input.translation, input.transcript, {
    typed: input.typed ?? false,
  })
  const { drilled = new Set<string>(), now = new Date() } = input
  const missed = new Set(missedIds)
  const reviewed = parts.flatMap((part): Reviewed[] => {
    if (missed.has(part.id)) return input.accepted ? [] : [{ part, outcome: 'again' }]
    if (drilled.has(part.id)) return []
    return [{ part, outcome: input.assembled ? 'hard' : 'good' }]
  })
  return recordAttempt(store, {
    lang: input.lang,
    mode: 'full',
    phraseKey: input.phraseKey,
    translation: input.translation,
    matchPercent: input.matchPercent,
    reviewed,
    now,
  })
}

/**
 * A sentence held against the natural way to say it: the words left out are Again and the others
 * Good. Text says nothing about sounds, so only words are rated.
 */
export function recordMeantAttempt(
  store: LearnStore,
  input: {
    lang: LangCode
    phraseKey: string
    translation: MatchTarget
    /** Gloss indices of the words the learner did not say. */
    missedWords: ReadonlySet<number>
    matchPercent: number
    now?: Date
  },
): Promise<Recorded> {
  const words = partsOfPhrase(input.lang, input.translation).filter((p) => p.kind === 'word')
  const missed = new Set(words.filter((p) => input.missedWords.has(p.wordIndex)).map((p) => p.id))
  const unique = new Map(words.map((p) => [p.id, p]))
  return recordAttempt(store, {
    lang: input.lang,
    mode: 'full',
    phraseKey: input.phraseKey,
    translation: input.translation,
    matchPercent: input.matchPercent,
    reviewed: [...unique.values()].map(
      ({ position: _position, wordIndex: _wordIndex, ...part }): Reviewed => ({
        part,
        outcome: missed.has(part.id) ? 'again' : 'good',
      }),
    ),
    now: input.now ?? new Date(),
  })
}

/** The end of a drill on one part: a pass is Hard (it needed the drill); a failed last try is a miss. */
export function recordDrill(
  store: LearnStore,
  input: {
    lang: LangCode
    phraseKey: string | null
    translation?: MatchTarget
    part: Part
    heard: boolean
    mode?: 'drill' | 'review'
    /** Typed or assembled: nothing was said, so a pass is never better than Hard. */
    typed?: boolean
    now?: Date
  },
): Promise<Recorded> {
  const review = input.mode === 'review' && !input.typed
  const { now = new Date() } = input
  let outcome: Outcome = 'again'
  if (input.heard) outcome = review ? 'good' : 'hard'
  return recordAttempt(store, {
    lang: input.lang,
    mode: input.mode ?? 'drill',
    phraseKey: input.phraseKey,
    ...(input.translation ? { translation: input.translation } : {}),
    matchPercent: input.heard ? 100 : 0,
    reviewed: [{ part: input.part, outcome }],
    now,
  })
}

/** A phrase the visitor opened, so a later session can come back to it. */
export function rememberPhrase(phrase: DeckPhrase): Promise<void> {
  return learnStore(true).remember(phrase)
}

export type PlanItem =
  | { kind: 'part'; part: Part; state: PartState; phrase: DeckPhrase; wordIndex: number }
  | { kind: 'phrase'; phrase: DeckPhrase }

/** Parts to review in a session, then phrases to say whole: about 12 minutes at a relaxed pace. */
const PLAN_PARTS = 6
const PLAN_PHRASES = 2

/** Due parts that keep failing first, each with a phrase to hear it in, then those phrases whole. */
export async function planSession(
  store: LearnStore,
  lang: LangCode,
  now: Date,
): Promise<PlanItem[]> {
  const due = await store.due(lang, now, 40)
  const phrases = await store.phraseForParts(
    lang,
    due.map((d) => d.part.id),
  )
  const items: PlanItem[] = []
  for (const { part, state } of due) {
    if (items.length >= PLAN_PARTS) break
    const phrase = phrases.get(part.id)
    const wordIndex = phrase
      ? partsOfPhrase(lang, phrase.translation).find((p) => p.id === part.id)?.wordIndex
      : undefined
    if (phrase && wordIndex !== undefined)
      items.push({ kind: 'part', part, state, phrase, wordIndex })
  }
  const seen = new Set<string>()
  for (const item of items.slice()) {
    if (item.kind !== 'part' || seen.has(item.phrase.key) || seen.size >= PLAN_PHRASES) continue
    seen.add(item.phrase.key)
    items.push({ kind: 'phrase', phrase: item.phrase })
  }
  return items
}

/** The plan, saved so the streak and the next visit know a session was started. */
export async function startSession(
  store: LearnStore,
  planned: number,
  now: Date,
): Promise<SessionRecord> {
  const day = localDay(now)
  const existing = await store.session(day)
  const session = existing ?? { day, planned, done: 0, seconds: 0, finished: false }
  if (!existing) await store.saveSession(session)
  return session
}

export async function saveProgress(
  store: LearnStore,
  session: SessionRecord,
  update: { done: number; seconds: number; finished: boolean },
): Promise<SessionRecord> {
  const next = { ...session, ...update }
  await store.saveSession(next)
  return next
}

/** The part with the earliest due time, with that time. */
function soonest(states: readonly PartState[]): { partId: string; at: string } | null {
  const first = states.toSorted((a, b) => a.due_at.localeCompare(b.due_at))[0]
  return first ? { partId: first.part_id, at: first.due_at } : null
}

/**
 * One scored proof turn: words missed are Again. Words used are Good when the reply was spoken,
 * Hard when it was typed, and not rated when it was tapped together from the learner's phrases.
 */
export function recordProofTurn(
  store: LearnStore,
  input: {
    lang: LangCode
    used: Part[]
    missed: Part[]
    matchPercent: number | null
    source?: TurnSource
    now?: Date
  },
): Promise<Recorded> {
  const used: Part[] = input.source === 'assembled' ? [] : input.used
  const outcome: Outcome = input.source === 'typed' ? 'hard' : 'good'
  return recordAttempt(store, {
    lang: input.lang,
    mode: 'proof',
    phraseKey: null,
    matchPercent: input.matchPercent,
    reviewed: [
      ...used.map((part): Reviewed => ({ part, outcome })),
      ...input.missed.map((part): Reviewed => ({ part, outcome: 'again' })),
    ],
    now: input.now ?? new Date(),
  })
}

/** Registers the parts of phrases a proof draws on, so the words it scores exist in the catalog. */
export async function registerPhrases(store: LearnStore, phrases: DeckPhrase[]): Promise<void> {
  await Promise.all(
    phrases.map(async (p) => {
      try {
        await store.saveReviews([], [], { key: p.key, parts: partsOfPhrase(p.lang, p.translation) })
      } catch {
        // one phrase that cannot be registered must not stop the others
      }
    }),
  )
}
