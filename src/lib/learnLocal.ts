import { partsOfPhrase, type Part } from '../../shared/parts.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import { getExample } from './api.ts'
import type { PartState } from './fsrs.ts'
import type {
  AttemptRecord,
  DeckPhrase,
  LearnStore,
  ProofRecord,
  SessionRecord,
} from './learnTypes.ts'

export const LEARN_KEY = 'self-translate.learn.v1'
const MAX_ATTEMPTS = 400
const MAX_DECK = 40
const MAX_PROOFS = 20
const MAX_SESSIONS = 120

interface StoredPhrase {
  key: string
  lang: LangCode
  english: string
  translation: Translation
  timings: Timings | null
}

interface Data {
  parts: Record<string, Part>
  states: Record<string, PartState>
  attempts: AttemptRecord[]
  deck: StoredPhrase[]
  sessions: Record<string, SessionRecord>
  proofs: ProofRecord[]
}

const empty = (): Data => ({
  parts: {},
  states: {},
  attempts: [],
  deck: [],
  sessions: {},
  proofs: [],
})

type Storage2 = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): Storage2 | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

const deckPhrase = (p: StoredPhrase): DeckPhrase => ({
  ...p,
  getAudio: async () => (await getExample(p.key, p.lang)).audio_mp3,
})

/** The anonymous learner's progress, kept in one localStorage entry on this device. */
export function createLocalStore(storage: Storage2 | null = defaultStorage()): LearnStore {
  const read = (): Data => {
    try {
      const raw = storage?.getItem(LEARN_KEY)
      return raw ? { ...empty(), ...(JSON.parse(raw) as Partial<Data>) } : empty()
    } catch {
      return empty()
    }
  }
  const write = (data: Data) => {
    try {
      storage?.setItem(LEARN_KEY, JSON.stringify(data))
    } catch {
      // full or unavailable storage only means progress is not kept
    }
  }
  const change = (fn: (data: Data) => void) => {
    const data = read()
    fn(data)
    write(data)
  }

  return {
    async states(ids) {
      const { states } = read()
      return new Map(ids.flatMap((id) => (states[id] ? [[id, states[id]] as const] : [])))
    },
    async due(lang, now, limit) {
      const { states, parts } = read()
      return Object.values(states)
        .filter((s) => parts[s.part_id]?.lang === lang && Date.parse(s.due_at) <= now.getTime())
        .slice(0, limit)
        .map((state) => ({ part: parts[state.part_id] as Part, state }))
    },
    async saveReviews(parts, states) {
      change((d) => {
        for (const p of parts) d.parts[p.id] = p
        for (const s of states) d.states[s.part_id] = s
      })
    },
    async addAttempt(attempt) {
      change((d) => {
        d.attempts = [...d.attempts, attempt].slice(-MAX_ATTEMPTS)
      })
    },
    async attempts(since, lang) {
      return read().attempts.filter((a) => a.lang === lang && a.created_at >= since)
    },
    async phraseForPart(lang, partId) {
      const found = read().deck.find(
        (p) => p.lang === lang && partsOfPhrase(lang, p.translation).some((x) => x.id === partId),
      )
      return found ? deckPhrase(found) : null
    },
    async partNames(ids) {
      const { parts } = read()
      return new Map(ids.flatMap((id) => (parts[id] ? [[id, parts[id]] as const] : [])))
    },
    async remember(phrase) {
      const { getAudio: _audio, ...stored } = phrase
      change((d) => {
        d.deck = [
          ...d.deck.filter((p) => !(p.key === phrase.key && p.lang === phrase.lang)),
          stored,
        ].slice(-MAX_DECK)
      })
    },
    async session(day) {
      return read().sessions[day] ?? null
    },
    async saveSession(session) {
      change((d) => {
        d.sessions[session.day] = session
        const days = Object.keys(d.sessions).toSorted()
        for (const old of days.slice(0, Math.max(0, days.length - MAX_SESSIONS)))
          delete d.sessions[old]
      })
    },
    async finishedDays() {
      return Object.values(read().sessions)
        .filter((s) => s.finished)
        .map((s) => s.day)
    },
    async addProof(proof) {
      change((d) => {
        d.proofs = [...d.proofs, proof].slice(-MAX_PROOFS)
      })
    },
    async latestProof(lang) {
      return read().proofs.findLast((p) => p.lang === lang) ?? null
    },
    async recentPhrases(lang, limit) {
      return read()
        .deck.filter((p) => p.lang === lang)
        .slice(-limit)
        .map(deckPhrase)
    },
  }
}
