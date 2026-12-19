import type { LangCode } from './languages.ts'
import type { Timings } from './types.ts'

/** The learner speaks this many times; the partner opens and answers each, so a proof is six turns. */
export const PROOF_LEARNER_TURNS = 3
export const PROOF_MAX_PARTS = 40
export const PROOF_MAX_TEXT_CHARS = 300
export const PROOF_MAX_SCENARIO_CHARS = 120
const DAY_MS = 24 * 60 * 60 * 1000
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
  scenario: string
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

/** One scored learner turn, as stored. */
export interface ScoredTurn {
  who: 'learner'
  text: string
  /** Share of the parts it used, or null when none were in play for this turn. */
  match: number | null
  missed: string[]
}

export function turnMatch(used: readonly string[], missed: readonly string[]): number | null {
  const total = used.length + missed.length
  return total === 0 ? null : Math.round((100 * used.length) / total)
}

/** The mean of the turns that had something to score; 0 when none did. */
export function proofScore(turns: ReadonlyArray<Pick<ScoredTurn, 'match'>>): number {
  const scored = turns.map((t) => t.match).filter((m): m is number => m !== null)
  if (scored.length === 0) return 0
  return Math.round(scored.reduce((a, b) => a + b, 0) / scored.length)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Monday of the week containing `now`, as yyyy-mm-dd in the local calendar. */
export function weekStart(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** When the proof's phrases come back: one week after it was taken. */
export function retestAt(now: Date): string {
  return new Date(now.getTime() + RETEST_DAYS * DAY_MS).toISOString()
}
