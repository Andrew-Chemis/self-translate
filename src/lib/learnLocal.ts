import { partsOfPhrase, type Part } from '../../shared/parts.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { Timings, Translation } from '../../shared/types.ts'
import { getExample, retryAudio } from './api.ts'
import { LEARN_KEY, OWN_KEY_PREFIX } from './learnKey.ts'
import { byUrgency, type PartState } from './fsrs.ts'
import type {
  AttemptRecord,
  DeckPhrase,
  LearnStore,
  ProofRecord,
  SessionRecord,
} from './learnTypes.ts'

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

const MAX_SPOKEN = 4
const spokenAudio = new Map<string, Promise<string>>()

/**
 * No audio is stored for the visitor's own sentences, so the first play on a page makes it again,
 * for one sentence slot. Every item of a session that uses the sentence then shares it.
 */
function deckAudio(p: StoredPhrase): Promise<string> {
  const id = `${p.lang}:${p.key}`
  const known = spokenAudio.get(id)
  if (known) return known
  const audio = fetchAudio(p)
  spokenAudio.set(id, audio)
  audio.catch(() => spokenAudio.delete(id))
  const [oldest] = spokenAudio.keys()
  if (spokenAudio.size > MAX_SPOKEN && oldest) spokenAudio.delete(oldest)
  return audio
}

async function fetchAudio(p: StoredPhrase): Promise<string> {
  if (!p.key.startsWith(OWN_KEY_PREFIX)) return (await getExample(p.key, p.lang)).audio_mp3
  const { natural, literal, gloss } = p.translation
  const spoken = { english: p.english, natural, literal, gloss, target_lang: p.lang }
  return (await retryAudio(spoken, { anonymous: true })).audio_mp3
}

/** The ids of every part some phrase of these holds. */
const partIds = (deck: readonly StoredPhrase[]): Set<string> =>
  new Set(deck.flatMap((p) => partsOfPhrase(p.lang, p.translation).map((part) => part.id)))

const deckPhrase = (p: StoredPhrase): DeckPhrase => ({ ...p, getAudio: () => deckAudio(p) })

/** The anonymous learner's progress, kept in one localStorage entry on this device. */
export function createLocalStore(storage: Storage2 | null = defaultStorage()): LearnStore {
  let cache: Data | undefined
  let cachedRaw: string | null | undefined
  // The entry is parsed again when its text changed, so another tab's progress and a seeded one count.
  const read = (): Data => {
    try {
      const raw = storage?.getItem(LEARN_KEY) ?? null
      if (cache && raw === cachedRaw) return cache
      cachedRaw = raw
      cache = raw ? { ...empty(), ...(JSON.parse(raw) as Partial<Data>) } : empty()
    } catch {
      cache = empty()
    }
    return cache
  }
  // False when storage is full or unavailable; the page then keeps the progress only until it closes.
  const change = (fn: (data: Data) => void): boolean => {
    const data = read()
    fn(data)
    if (!storage) return false
    try {
      const text = JSON.stringify(data)
      storage.setItem(LEARN_KEY, text)
      cachedRaw = text
      return true
    } catch {
      return false
    }
  }
  /** For what the screen reports as saved, which it must not when it was not. */
  const keep = (fn: (data: Data) => void) => {
    if (!change(fn)) throw new Error('Progress could not be kept on this device.')
  }

  return {
    async states(ids) {
      const { states } = read()
      return new Map(ids.flatMap((id) => (states[id] ? [[id, states[id]] as const] : [])))
    },
    async due(lang, now, limit) {
      const { states, parts, deck } = read()
      const held = partIds(deck.filter((p) => p.lang === lang))
      const due = Object.values(states).filter(
        (s) =>
          parts[s.part_id]?.lang === lang &&
          parts[s.part_id]?.kind === 'word' &&
          held.has(s.part_id) &&
          Date.parse(s.due_at) <= now.getTime(),
      )
      return byUrgency(due)
        .slice(0, limit)
        .map((state) => ({ part: parts[state.part_id] as Part, state }))
    },
    async dueCount(lang, now) {
      const { states, parts, deck } = read()
      const held = partIds(deck.filter((p) => p.lang === lang))
      return Object.values(states).filter(
        (s) =>
          parts[s.part_id]?.lang === lang &&
          parts[s.part_id]?.kind === 'word' &&
          held.has(s.part_id) &&
          Date.parse(s.due_at) <= now.getTime(),
      ).length
    },
    async saveReviews(parts, states) {
      keep((d) => {
        for (const p of parts) d.parts[p.id] = p
        for (const s of states) d.states[s.part_id] = s
      })
    },
    async addAttempt(attempt) {
      keep((d) => {
        d.attempts = [...d.attempts, attempt].slice(-MAX_ATTEMPTS)
      })
    },
    async attempts(since, lang) {
      return read().attempts.filter((a) => a.lang === lang && a.created_at >= since)
    },
    async phraseForParts(lang, ids) {
      const wanted = new Set(ids)
      const found = new Map<string, DeckPhrase>()
      for (const phrase of read().deck) {
        if (phrase.lang !== lang) continue
        for (const { id } of partsOfPhrase(lang, phrase.translation)) {
          if (wanted.has(id) && !found.has(id)) found.set(id, deckPhrase(phrase))
        }
      }
      return found
    },
    async remember(phrase) {
      const { getAudio: _audio, ...stored } = phrase
      keep((d) => {
        const before = d.deck
        d.deck = [
          ...before.filter((p) => !(p.key === phrase.key && p.lang === phrase.lang)),
          stored,
        ].slice(-MAX_DECK)
        // Parts only a dropped phrase held would otherwise stay, and grow without bound.
        const held = partIds(d.deck)
        for (const id of partIds(before)) {
          if (held.has(id)) continue
          delete d.parts[id]
          delete d.states[id]
        }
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
    async recentProofs(lang, limit) {
      return read()
        .proofs.filter((p) => p.lang === lang)
        .toReversed()
        .slice(0, limit)
    },
    async recentPhrases(lang, limit) {
      return read()
        .deck.filter((p) => p.lang === lang)
        .slice(-limit)
        .map(deckPhrase)
    },
  }
}
