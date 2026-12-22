import type { LangCode } from '../../shared/languages.ts'
import type { Part, PhrasePart } from '../../shared/parts.ts'
import type { ScoredTurn } from '../../shared/proof.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import type { PartState } from './fsrs.ts'

export type AttemptMode = 'full' | 'drill' | 'review' | 'proof'

export interface AttemptRecord {
  /** A sample phrase's id (anonymous) or a saved phrase's uuid; null for a proof turn. */
  phrase_key: string | null
  lang: LangCode
  mode: AttemptMode
  match_percent: number | null
  missed_part_ids: string[]
  created_at: string
}

export interface SessionRecord {
  /** Local calendar day, yyyy-mm-dd. */
  day: string
  planned: number
  done: number
  seconds: number
  finished: boolean
}

export interface ProofRecord {
  lang: LangCode
  week_start: string
  scenario: string
  turns: ScoredTurn[]
  score: number
  /** Scores only: the learner's recordings are not kept. */
  retest_at: string
  created_at: string
}

/** A phrase the learner can be asked about again, with a way to fetch its audio. */
export interface DeckPhrase {
  key: string
  lang: LangCode
  english: string
  translation: Translation
  timings: Timings | null
  getAudio: () => Promise<string>
}

/** A part with its review state. */
export interface PartRecord {
  part: Part
  state: PartState
}

/** Where a learner's progress lives: the device (anonymous) or the account. */
export interface LearnStore {
  states(ids: string[]): Promise<Map<string, PartState>>
  /** Parts due by `now` in a language, most urgent first (`byUrgency`). */
  due(lang: LangCode, now: Date, limit: number): Promise<PartRecord[]>
  /** How many parts are due that a phrase of the learner holds, so each can be reviewed in a word. */
  dueCount(lang: LangCode, now: Date): Promise<number>
  /** Saves the new states; `phrase` says which phrase's parts these are, so they can be registered. */
  saveReviews(
    parts: Part[],
    states: PartState[],
    phrase: { key: string; parts: PhrasePart[] } | null,
  ): Promise<void>
  addAttempt(attempt: AttemptRecord): Promise<void>
  attempts(since: string, lang: LangCode): Promise<AttemptRecord[]>
  /** For each part id that some phrase holds, the newest such phrase; ids no phrase holds are absent. */
  phraseForParts(lang: LangCode, partIds: string[]): Promise<Map<string, DeckPhrase>>
  /** Local only: a phrase the visitor opened, so later sessions can return to it. */
  remember(phrase: DeckPhrase): Promise<void>
  session(day: string): Promise<SessionRecord | null>
  saveSession(session: SessionRecord): Promise<void>
  finishedDays(): Promise<string[]>
  addProof(proof: ProofRecord): Promise<void>
  /** The learner's proofs in a language, newest first. */
  recentProofs(lang: LangCode, limit: number): Promise<ProofRecord[]>
  /** The learner's own recent phrases in a language, for a proof. */
  recentPhrases(lang: LangCode, limit: number): Promise<DeckPhrase[]>
}
