import { describe, expect, it, vi } from 'vitest'
import { gloss } from './fixtures/phrases.ts'
import { listPhrases, searchPhrases, splitPage } from '../src/lib/phrases.ts'
import type { PhraseRow } from '../shared/types.ts'

const mocks = vi.hoisted(() => ({ builder: {} as unknown }))
vi.mock('../src/lib/backend.ts', () => ({ backend: () => ({ from: () => mocks.builder }) }))

function row(over: Partial<PhraseRow>): PhraseRow {
  return {
    id: 'x',
    target_lang: 'ja',
    english: 'Where is the station?',
    natural_text: '駅はどこですか？',
    literal_text: 'Station topic where is?',
    gloss: [gloss('駅', 0, { reading: 'えき', romaji: 'eki', meaning: 'station' })],
    timings: null,
    voice_id: 'Kazuha',
    practice_again: false,
    created_at: '2026-12-16T00:00:00Z',
    last_practiced_at: null,
    practice_count: 0,
    interval_days: 0,
    next_review_at: null,
    ...over,
  }
}

const rows = [
  row({ id: '1' }),
  row({
    id: '2',
    english: 'I like coffee',
    natural_text: 'コーヒーが好きです',
    gloss: [],
    practice_again: true,
  }),
  row({
    id: '3',
    target_lang: 'es',
    english: 'Where is the library?',
    natural_text: '¿Dónde está la biblioteca?',
    gloss: [],
  }),
]
describe('searchPhrases', () => {
  it('returns everything for an empty filter', () => {
    expect(searchPhrases(rows, '')).toHaveLength(3)
  })

  it('searches English, the target text and gloss entries, ignoring case', () => {
    expect(searchPhrases(rows, 'COFFEE').map((r) => r.id)).toEqual(['2'])
    expect(searchPhrases(rows, 'コーヒー').map((r) => r.id)).toEqual(['2'])
    expect(searchPhrases(rows, 'eki').map((r) => r.id)).toEqual(['1'])
  })
})

describe('listPhrases paging', () => {
  it('splitPage trims the look-ahead row and reports more', () => {
    const fetched = Array.from({ length: 51 }, (_, i) => row({ id: String(i) }))
    const page = splitPage(fetched)
    expect(page.rows).toHaveLength(50)
    expect(page.hasMore).toBe(true)
    expect(splitPage(fetched.slice(0, 50)).hasMore).toBe(false)
  })

  it('asks the database for the filter and the window, fifty at a time', async () => {
    const calls: Array<[string, ...unknown[]]> = []
    const builder: Record<string, unknown> = {}
    for (const name of ['select', 'eq', 'order', 'range']) {
      builder[name] = (...args: unknown[]) => {
        calls.push([name, ...args])
        return builder
      }
    }
    // A query builder is awaitable in the client library; this stand-in must be too.
    // oxlint-disable-next-line unicorn/no-thenable
    builder.then = (resolve: (v: unknown) => void) =>
      resolve({ data: Array.from({ length: 51 }, (_, i) => row({ id: String(i) })), error: null })
    mocks.builder = builder
    const page = await listPhrases({ offset: 100, practiceAgainOnly: true, lang: 'es' })
    expect(page.rows).toHaveLength(50)
    expect(page.hasMore).toBe(true)
    expect(calls).toContainEqual(['eq', 'practice_again', true])
    expect(calls).toContainEqual(['eq', 'target_lang', 'es'])
    expect(calls).toContainEqual(['range', 100, 150])
  })

  it('takes the window size from limit', async () => {
    const calls: Array<[string, ...unknown[]]> = []
    const builder: Record<string, unknown> = {}
    for (const name of ['select', 'eq', 'order', 'range', 'or']) {
      builder[name] = (...args: unknown[]) => {
        calls.push([name, ...args])
        return builder
      }
    }
    // oxlint-disable-next-line unicorn/no-thenable
    builder.then = (resolve: (v: unknown) => void) =>
      resolve({ data: Array.from({ length: 101 }, (_, i) => row({ id: String(i) })), error: null })
    mocks.builder = builder
    const page = await listPhrases({
      offset: 0,
      limit: 100,
      practiceAgainOnly: false,
      lang: 'all',
    })
    expect(page.rows).toHaveLength(100)
    expect(page.hasMore).toBe(true)
    expect(calls).toContainEqual(['range', 0, 100])
  })
})
