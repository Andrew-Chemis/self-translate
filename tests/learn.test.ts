import { describe, expect, it, vi } from 'vitest'
import { isPartDue, reviewPart } from '../src/lib/fsrs.ts'
import {
  planSession,
  registerPhrases,
  recordDrill,
  recordFullAttempt,
  saveProgress,
  startSession,
} from '../src/lib/learn.ts'
import type { LearnStore } from '../src/lib/learnTypes.ts'
import { LEARN_KEY } from '../src/lib/learnKey.ts'
import { createLocalStore } from '../src/lib/learnLocal.ts'
import { gloss } from './fixtures/phrases.ts'

const retryAudio = vi.hoisted(() => vi.fn(async () => ({ audio_mp3: 'AAAA' })))
vi.mock('../src/lib/api.ts', async (original) => ({ ...(await original<object>()), retryAudio }))

function memory() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

const itsu = {
  natural: 'いつ',
  literal: 'when',
  gloss: [gloss('いつ', 0, { reading: 'いつ', meaning: 'when' })],
}
const phrase = {
  key: 'b-when',
  lang: 'ja' as const,
  english: 'When?',
  translation: itsu,
  timings: null,
}
const t0 = new Date('2026-12-19T10:00:00.000Z')

describe('reviewPart', () => {
  it('starts a new card and schedules it by the rating', () => {
    const again = reviewPart('ja:s:つ', null, 'again', t0)
    const good = reviewPart('ja:s:つ', null, 'good', t0)
    expect(again.reps).toBe(1)
    expect(Date.parse(good.due_at)).toBeGreaterThanOrEqual(Date.parse(again.due_at))
    expect(isPartDue(again, new Date(t0.getTime() + 3_600_000))).toBe(true)
  })

  it('counts a lapse when a review card is missed', () => {
    let s = reviewPart('p', null, 'good', t0)
    for (let i = 0; i < 4; i++) s = reviewPart('p', s, 'good', new Date(s.due_at))
    const lapsed = reviewPart('p', s, 'again', new Date(s.due_at))
    expect(lapsed.lapses).toBeGreaterThan(s.lapses)
    expect(lapsed.stability).toBeLessThan(s.stability)
  })
})

describe('recording attempts', () => {
  it('leaves the words a right answer did without unrated', async () => {
    const store = createLocalStore(memory())
    const r = await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      accepted: true,
      now: t0,
    })
    expect(r.missed).toEqual([])
    expect((await store.states(['ja:s:つ'])).size).toBe(0)
    expect((await store.states(['ja:s:い'])).get('ja:s:い')?.reps).toBe(1)
  })

  it('rates missed parts Again right away and keeps the attempt', async () => {
    const store = createLocalStore(memory())
    const r = await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      now: t0,
    })
    expect(r.nextDue?.partId === 'ja:s:つ' || r.nextDue?.partId === 'ja:w:いつ').toBe(true)
    const states = await store.states(['ja:s:つ', 'ja:s:い'])
    expect(states.get('ja:s:つ')?.reps).toBe(1)
    expect(states.get('ja:s:い')?.reps).toBe(1)
    const [attempt] = await store.attempts('2026-12-19T00:00:00.000Z', 'ja')
    expect(attempt).toMatchObject({ mode: 'full', phrase_key: 'b-when', match_percent: 40 })
    expect(attempt?.missed_part_ids.toSorted()).toEqual(['ja:s:つ', 'ja:w:いつ'])
  })

  it('rates the words of a bank-built answer Hard, and a Latin-only spoken transcript as missed', async () => {
    const store = createLocalStore(memory())
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'いつ',
      matchPercent: 100,
      typed: true,
      assembled: true,
      now: t0,
    })
    const built = (await store.states(['ja:w:いつ'])).get('ja:w:いつ')
    const good = reviewPart('x', null, 'good', t0)
    expect(built && built.stability < good.stability).toBe(true)
    const spoken = createLocalStore(memory())
    await recordFullAttempt(spoken, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'OK',
      matchPercent: 0,
      now: t0,
    })
    const [attempt] = await spoken.attempts('2026-12-19T00:00:00.000Z', 'ja')
    expect(attempt?.missed_part_ids).toContain('ja:w:いつ')
  })

  it('rates a pass after a drill Hard, and does not rate the drilled part twice', async () => {
    const store = createLocalStore(memory())
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      now: t0,
    })
    const part = {
      id: 'ja:s:つ',
      lang: 'ja' as const,
      kind: 'sound' as const,
      surface: 'つ',
      reading: 'つ',
      meaning: '',
    }
    await recordDrill(store, { lang: 'ja', phraseKey: 'b-when', part, heard: true, now: t0 })
    expect((await store.states(['ja:s:つ'])).get('ja:s:つ')?.reps).toBe(2)
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'いつ',
      matchPercent: 100,
      drilled: new Set(['ja:s:つ']),
      now: t0,
    })
    const states = await store.states(['ja:s:つ', 'ja:s:い'])
    expect(states.get('ja:s:つ')?.reps).toBe(2)
    expect(states.get('ja:s:い')?.reps).toBe(2)
  })
})

describe('planSession', () => {
  const later = new Date(t0.getTime() + 3_600_000)
  const practise = async (store: LearnStore, word: string) => {
    const translation = { natural: word, literal: word, gloss: [gloss(word, 0)] }
    await store.remember({ ...phrase, key: word, translation, getAudio: async () => '' })
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: word,
      translation,
      transcript: 'x',
      matchPercent: 0,
      typed: true,
      now: t0,
    })
  }

  it('is empty for a new learner, and one sentence for one practised sentence', async () => {
    const store = createLocalStore(memory())
    expect(await planSession(store, 'ja', t0)).toEqual([])
    await store.remember({ ...phrase, getAudio: async () => '' })
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      now: t0,
    })
    expect((await planSession(store, 'ja', later)).map((p) => p.key)).toEqual(['b-when'])
  })

  it('holds five sentences at most', async () => {
    const store = createLocalStore(memory())
    for (const word of ['水', '駅', '本', '犬', '雨', '傘']) await practise(store, word)
    const plan = await planSession(store, 'ja', later)
    expect(new Set(plan.map((p) => p.key)).size).toBe(5)
  })

  it('leaves out sounds, which a typed answer never rates', async () => {
    const store = createLocalStore(memory())
    await store.remember({ ...phrase, getAudio: async () => '' })
    const part = {
      id: 'ja:s:つ',
      lang: 'ja' as const,
      kind: 'sound' as const,
      surface: 'つ',
      reading: 'つ',
      meaning: '',
    }
    await store.saveReviews([part], [reviewPart(part.id, null, 'again', t0)], null)
    expect(await planSession(store, 'ja', later)).toEqual([])
    expect(await store.dueCount('ja', later)).toBe(0)
  })
})

describe('sessions and storage', () => {
  it('saves a started session, then a finished one, and lists finished days', async () => {
    const store = createLocalStore(memory())
    const s = await startSession(store, 4, t0)
    expect(s).toMatchObject({ planned: 4, done: 0, finished: false })
    expect(await store.finishedDays()).toEqual([])
    await saveProgress(store, s, { done: 4, seconds: 600, finished: true })
    expect(await store.finishedDays()).toEqual([s.day])
  })

  it('keeps scores and text only, and survives unreadable storage', async () => {
    const mem = memory()
    const store = createLocalStore(mem)
    await store.addProof({
      lang: 'ja',
      week_start: '2026-12-14',
      scenario: 'Cafe',
      score: 80,
      turns: [{ who: 'learner', text: 'みず', match: 80, missed: [] }],
      retest_at: '2026-12-26T10:00:00.000Z',
      created_at: t0.toISOString(),
    })
    expect(mem.getItem(LEARN_KEY)).not.toMatch(/audio|mp3|blob/i)
    expect((await store.recentProofs('ja', 1))[0]?.score).toBe(80)
    mem.setItem(LEARN_KEY, '{not json')
    expect(await createLocalStore(mem).finishedDays()).toEqual([])
    expect(await createLocalStore(null).states(['x'])).toEqual(new Map())
  })
})

describe('the urgency order of due parts', () => {
  it('ranks before it cuts, so the part that keeps failing is never dropped', async () => {
    const store = createLocalStore(memory())
    const part = (surface: string) => ({
      id: `ja:w:${surface}`,
      lang: 'ja' as const,
      kind: 'word' as const,
      surface,
      reading: surface,
      meaning: '',
    })
    const state = (id: string, lapses: number) => ({
      ...reviewPart(id, null, 'again', t0),
      lapses,
      due_at: t0.toISOString(),
    })
    const [a, b, c] = ['あ', 'い', 'う'].map(part) as [
      ReturnType<typeof part>,
      ReturnType<typeof part>,
      ReturnType<typeof part>,
    ]
    const translation = {
      natural: 'あいう',
      literal: '',
      gloss: [gloss('あ', 0), gloss('い', 0), gloss('う', 0)],
    }
    await store.remember({ ...phrase, translation, getAudio: async () => '' })
    await store.saveReviews([a, b, c], [state(a.id, 0), state(b.id, 5), state(c.id, 2)], null)
    const due = await store.due('ja', t0, 2)
    expect(due.map((d) => d.part.surface)).toEqual(['い', 'う'])
  })
})

describe('an empty day', () => {
  const full = (store: LearnStore, now: Date) =>
    recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'いつ',
      matchPercent: 100,
      now,
    })

  it('counts one full try as the finished session when nothing is due', async () => {
    const store = createLocalStore(memory())
    await full(store, t0)
    expect(await store.finishedDays()).toHaveLength(1)
    expect(await store.session((await store.finishedDays())[0] as string)).toMatchObject({
      planned: 0,
      finished: true,
    })
  })

  it('does not count a try while parts are due, or replace a session already started', async () => {
    const store = createLocalStore(memory())
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      now: t0,
    })
    const later = new Date(t0.getTime() + 3_600_000)
    await store.saveSession({ day: '2000-01-01', planned: 0, done: 0, seconds: 0, finished: false })
    const before = await store.finishedDays()
    await full(store, later)
    expect(await store.finishedDays()).toEqual(before)
  })
})

describe('registering the parts of phrases', () => {
  it('keeps going when one phrase cannot be registered', async () => {
    const seen: string[] = []
    const store = {
      saveReviews: async (_p: unknown, _s: unknown, ph: { key: string } | null) => {
        if (ph?.key === 'bad') throw new Error('no')
        seen.push(ph?.key ?? '')
      },
    } as unknown as LearnStore
    const mk = (key: string) => ({ ...phrase, key, getAudio: async () => '' })
    await registerPhrases(store, [mk('a'), mk('bad'), mk('c')])
    expect(seen.toSorted()).toEqual(['a', 'c'])
  })
})

describe('phraseForParts', () => {
  it('finds a phrase for each part in one read, and omits unknown parts', async () => {
    const store = createLocalStore(memory())
    await store.remember({ ...phrase, getAudio: async () => '' })
    const found = await store.phraseForParts('ja', ['ja:s:つ', 'ja:s:ぬ'])
    expect([...found.keys()]).toEqual(['ja:s:つ'])
    expect(found.get('ja:s:つ')?.key).toBe('b-when')
  })
})

describe('the due count', () => {
  it('counts only due parts that a remembered phrase holds', async () => {
    const store = createLocalStore(memory())
    await recordFullAttempt(store, {
      lang: 'ja',
      phraseKey: 'b-when',
      translation: itsu,
      transcript: 'い',
      matchPercent: 40,
      now: t0,
    })
    const later = new Date(t0.getTime() + 3_600_000)
    expect(await store.dueCount('ja', later)).toBe(0)
    await store.remember({ ...phrase, getAudio: async () => '' })
    expect(await store.dueCount('ja', later)).toBeGreaterThan(0)
    expect(await store.dueCount('es', later)).toBe(0)
  })
})

describe('the device deck', () => {
  const sentence = (word: string) => ({
    key: `own:${word}`,
    lang: 'es' as const,
    english: word,
    translation: { natural: word, literal: word, gloss: [gloss(word, 0)] },
    timings: null,
    getAudio: async () => '',
  })
  const miss = (store: LearnStore, word: string) =>
    recordFullAttempt(store, {
      lang: 'es',
      phraseKey: `own:${word}`,
      translation: sentence(word).translation,
      transcript: 'x',
      matchPercent: 0,
      typed: true,
      now: t0,
    })
  const later = new Date(t0.getTime() + 86_400_000)

  it('drops the progress of words no kept phrase holds', async () => {
    const store = createLocalStore(memory())
    await store.remember(sentence('uno'))
    await miss(store, 'uno')
    expect(await store.dueCount('es', later)).toBe(1)
    for (let i = 0; i < 40; i++) await store.remember(sentence(`palabra${i}`))
    expect(await store.states(['es:w:uno'])).toEqual(new Map())
    expect(await store.due('es', later, 10)).toEqual([])
  })

  it('makes the audio of a sentence once for all the items that play it, and again after a failure', async () => {
    const store = createLocalStore(memory())
    await store.remember(sentence('tres'))
    retryAudio.mockRejectedValueOnce(new Error('down'))
    const deck = async () => (await store.recentPhrases('es', 1))[0]!
    await expect((await deck()).getAudio()).rejects.toThrow('down')
    expect(await (await deck()).getAudio()).toBe('AAAA')
    expect(await (await deck()).getAudio()).toBe('AAAA')
    expect(retryAudio).toHaveBeenCalledTimes(2)
  })

  it('leaves a word with no phrase out of what is due, as the count does', async () => {
    const store = createLocalStore(memory())
    await miss(store, 'dos')
    expect(await store.dueCount('es', later)).toBe(0)
    expect(await store.due('es', later, 10)).toEqual([])
  })

  it('does not report a save that storage refused', async () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    for (const store of [createLocalStore(full), createLocalStore(null)]) {
      await expect(store.remember(sentence('tres'))).rejects.toThrow('could not be kept')
      await expect(miss(store, 'tres')).rejects.toThrow('could not be kept')
    }
  })
})
