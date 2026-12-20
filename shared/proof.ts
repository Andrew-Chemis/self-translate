import { DAY_MS, localDay, startOfDay } from './dates.ts'
import type { LangCode } from './languages.ts'
import type { Timings } from './types.ts'

/** The learner speaks this many times; the partner opens and answers each, so a proof is six turns. */
export const PROOF_LEARNER_TURNS = 3
export const PROOF_MAX_PARTS = 40
export const PROOF_MAX_TEXT_CHARS = 300
/** The role-play scenarios; the server accepts only these, by their exact text. */
export const SCENARIOS = [
  'Ordering a drink at a cafe',
  'Asking where something is',
  'Meeting someone for the first time',
  'Shopping for a small gift',
] as const
export type Scenario = (typeof SCENARIOS)[number]
/** The longest line the partner speaks; a client-supplied partner turn is cut to it. */
export const PROOF_MAX_PARTNER_CHARS = 200
const RETEST_DAYS = 7

export interface ProofLine {
  who: 'partner' | 'learner'
  text: string
}

/** A word the proof should hear the learner use. */
export interface ProofPart {
  id: string
  surface: string
}

export interface ProofTurnInput {
  scenario: Scenario
  lang: LangCode
  /** Earlier turns, oldest first; empty for the opening call. */
  turns: ProofLine[]
  /** The learner's transcript or typed reply; empty for the opening call. */
  reply: string
  parts: ProofPart[]
}

export interface ProofTurnResult {
  /** The partner's next line, in the target language. */
  line: string
  /** The line in hiragana, and in Hepburn romaji, for Japanese; empty for Spanish and Italian. */
  reading: string
  romaji: string
  /** The line in English. */
  english: string
  /** Base64 MP3 of the line; empty when the speech failed. */
  audio_mp3: string
  voice_id: string
  timings: Timings | null
  audio_failed?: boolean
  /** Ids from the request's parts that the learner's reply used. */
  used: string[]
  /** Ids the reply tried and got wrong or left out where the line called for them. */
  missed: string[]
  /** True when this line closes the conversation. */
  final: boolean
}

/** How a reply was made: spoken, typed by hand, or tapped together from the learner's own phrases. */
export type TurnSource = 'voice' | 'typed' | 'assembled'

/** One scored learner turn, as stored. */
export interface ScoredTurn {
  who: 'learner'
  text: string
  /** Absent on a proof saved before it was kept; such a turn counts as spoken. */
  source?: TurnSource
  /** Share of the parts it used, or null when none were in play for this turn. */
  match: number | null
  /** Ids of the words in play that this reply used; absent on a proof saved before they were kept. */
  used?: string[]
  missed: string[]
}

export function turnMatch(used: readonly string[], missed: readonly string[]): number | null {
  const total = used.length + missed.length
  return total === 0 ? null : Math.round((100 * used.length) / total)
}

type Judgeable = Partial<Pick<ScoredTurn, 'used' | 'missed' | 'text' | 'source'>>

const normReply = (t: string): string => t.toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '')
const sameReply = (a: string, b: string): boolean =>
  normReply(a) !== '' && normReply(a) === normReply(b)

/** Per turn: whether it repeats an earlier reply of the proof word for word. */
export function repeatedReplies(turns: ReadonlyArray<Pick<ScoredTurn, 'text'>>): boolean[] {
  return turns.map((t, i) => turns.slice(0, i).some((earlier) => sameReply(earlier.text, t.text)))
}

/** A turn adds to the score only when it was spoken or typed and says something new. */
function countedTurns<T extends Judgeable>(turns: readonly T[]): T[] {
  const repeated = repeatedReplies(turns.map((t) => ({ text: t.text ?? '' })))
  return turns.filter((t, i) => t.source !== 'assembled' && !(t.text && repeated[i]))
}

/** Whether any reply was typed or tapped together, which makes the whole proof a typed proof. */
export function isTypedProof(turns: ReadonlyArray<Pick<ScoredTurn, 'source'>>): boolean {
  return turns.some((t) => t.source === 'typed' || t.source === 'assembled')
}

/**
 * The share of the learner's words that the proof heard, as a whole percent. Each word counts
 * once however many replies repeat it, and a reply that repeats an earlier one or was tapped
 * together from the learner's phrases adds nothing. A proof saved before the words were kept is
 * the mean of its turns.
 */
export function proofScore(turns: ReadonlyArray<Pick<ScoredTurn, 'match'> & Judgeable>): number {
  const counts = wordsUsed(turns)
  if (counts) return counts.total === 0 ? 0 : Math.round((100 * counts.used) / counts.total)
  const scored = turns.map((t) => t.match).filter((m): m is number => m !== null)
  if (scored.length === 0) return 0
  return Math.round(scored.reduce((a, b) => a + b, 0) / scored.length)
}

/** Monday of the week containing `now`, as yyyy-mm-dd in the local calendar. */
export function weekStart(now: Date): string {
  const d = startOfDay(now)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return localDay(d)
}

/** When the proof's phrases come back: one week after it was taken. */
export function retestAt(now: Date): string {
  return new Date(now.getTime() + RETEST_DAYS * DAY_MS).toISOString()
}

/** Words each scenario tends to need, matched against the English of the learner's phrases. */
const SCENARIO_WORDS: Record<Scenario, readonly string[]> = {
  'Ordering a drink at a cafe': [
    'water',
    'coffee',
    'tea',
    'drink',
    'soup',
    'onions',
    'table',
    'check',
    'hungry',
    'menu',
    'would like',
    'please',
  ],
  'Asking where something is': [
    'where',
    'station',
    'bathroom',
    'bus',
    'train',
    'lost',
    'museum',
    'open',
    'wifi',
    'nearest',
  ],
  'Meeting someone for the first time': [
    'nice to meet',
    'name',
    'morning',
    'happy',
    'learning',
    'speak',
    'slowly',
    'tomorrow',
    'cats',
    'dogs',
  ],
  'Shopping for a small gift': [
    'how much',
    'this',
    'credit',
    'cards',
    'looking',
    'apple',
    'shop',
    'thank you',
    'buy',
  ],
}

/**
 * The scenario whose words overlap the learner's phrases most. A tie, or no overlap, goes to the
 * week's turn in the list, so a learner with no match still gets a different one each week.
 */
export function pickScenario(phrases: ReadonlyArray<string>, now: Date): Scenario {
  const text = phrases.join(' ').toLowerCase()
  const overlap = (scenario: Scenario) =>
    SCENARIO_WORDS[scenario].filter((word) => text.includes(word)).length
  const best = Math.max(...SCENARIOS.map(overlap))
  const tied = SCENARIOS.filter((scenario) => overlap(scenario) === best)
  const week = Math.floor(Date.parse(`${weekStart(now)}T00:00:00Z`) / (7 * DAY_MS))
  return tied[week % tied.length] as Scenario
}

/** The distinct words used out of the distinct words judged, across a proof's replies; null for a proof saved before they were kept. */
export function wordsUsed(
  turns: ReadonlyArray<Judgeable & { match?: number | null }>,
): { used: number; total: number } | null {
  if (turns.length === 0 || turns.some((t) => t.used === undefined)) return null
  const counted = countedTurns(turns)
  const used = new Set(counted.flatMap((t) => t.used ?? []))
  const judged = new Set([...used, ...counted.flatMap((t) => t.missed ?? [])])
  return { used: used.size, total: judged.size }
}

/** The first proof of each week is the one that counts; later tries that week are practice. */
export function countedProofs<T extends { week_start: string; created_at: string }>(
  proofs: readonly T[],
): T[] {
  const first = new Map<string, T>()
  for (const p of proofs) {
    const seen = first.get(p.week_start)
    if (!seen || p.created_at < seen.created_at) first.set(p.week_start, p)
  }
  return [...first.values()].toSorted((a, b) => b.created_at.localeCompare(a.created_at))
}
