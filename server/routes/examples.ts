import type { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { ApiError } from '../errors.ts'
import type { Pipeline } from '../pipeline.ts'
import { withQuota } from '../quota.ts'
import { langFrom, readBody } from '../request.ts'
import { matchesFix, sampleFix } from '../sampleFixes.ts'
import { findPhrase } from '../../shared/phrases.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import { buildSentence } from '../../shared/script.ts'

const PREVIEW_TTL_MS = 10 * 60 * 1000
/** A miss is asked again soon, because the example may be stored a moment later. */
const PREVIEW_MISS_TTL_MS = 30 * 1000
const MAX_PREVIEW_IDS = 6

/** Examples are the fixed catalogue in shared/phrases.ts, cached by phrase id per server instance. */
export function registerExamples(app: Hono, deps: AppDeps, pipeline: Pipeline): void {
  const cache = new Map<string, Promise<PhraseResult>>()

  /** Stored example, else a fresh one that spends the examples' own budget, never the anonymous cap. */
  async function loadExample(
    lang: LangCode,
    phraseId: string,
    english: string,
  ): Promise<PhraseResult> {
    const stored = await deps.examples.get(lang, phraseId)
    const fix = sampleFix(lang, phraseId)
    if (stored && (!fix || matchesFix(stored, fix))) return stored
    const spec = { owner: null, caps: deps.config.exampleCaps, kind: 'example' } as const
    const result = await withQuota(deps.usage, spec, async (slot) => {
      const fresh = fix
        ? await pipeline.withAudio(english, lang, fix)
        : await pipeline.runPipeline(english, lang)
      if (fresh.audio_failed) await slot.refund()
      return fresh
    })
    if (!result.audio_failed) await deps.examples.put(lang, phraseId, result)
    return result
  }

  // Target text of examples already stored, for the sample list. Never generates, never spends a cap.
  interface Preview {
    text: string
    kana?: string
    romaji?: string
  }
  const previews = new Map<string, { at: number; value: Preview | null }>()

  async function previewOf(lang: LangCode, id: string, now: number): Promise<Preview | null> {
    const key = `${lang}:${id}`
    const known = previews.get(key)
    if (known && now - known.at < (known.value ? PREVIEW_TTL_MS : PREVIEW_MISS_TTL_MS)) {
      return known.value
    }
    let stored: PhraseResult | null
    try {
      stored = await deps.examples.get(lang, id)
    } catch {
      // A store error is not a miss: nothing is remembered, so the next request asks again.
      return null
    }
    const shown = stored && !stored.audio_failed ? (sampleFix(lang, id) ?? stored) : null
    const value: Preview | null = shown
      ? {
          text: shown.natural,
          ...(lang === 'ja'
            ? {
                kana: buildSentence(shown.natural, shown.gloss, 'kana'),
                romaji: buildSentence(shown.natural, shown.gloss, 'romaji'),
              }
            : {}),
        }
      : null
    previews.set(key, { at: now, value })
    return value
  }

  app.post('/api/example-previews', async (c) => {
    const body = await readBody(c)
    const lang = langFrom(body.targetLang)
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, MAX_PREVIEW_IDS) : []
    const now = (deps.now ?? Date.now)()
    const out: Record<string, string> = {}
    const readings: Record<string, { kana: string; romaji: string }> = {}
    await Promise.all(
      ids.map(async (id) => {
        const phrase = typeof id === 'string' ? findPhrase(id) : undefined
        const found = phrase ? await previewOf(lang, phrase.id, now) : null
        if (!phrase || !found) return
        out[phrase.id] = found.text
        if (found.kana && found.romaji)
          readings[phrase.id] = { kana: found.kana, romaji: found.romaji }
      }),
    )
    c.header('Cache-Control', 'no-store')
    return c.json({ previews: out, readings })
  })

  app.post('/api/examples', async (c) => {
    const body = await readBody(c)
    const lang = langFrom(body.targetLang)
    const phrase = findPhrase(body.phraseId)
    if (!phrase) throw new ApiError('bad_request', 400, 'Unknown example.')
    const key = `${lang}:${phrase.id}`
    c.header('Cache-Control', 'no-store')

    const cached = cache.get(key)
    if (cached) return c.json(await cached)

    const pending = loadExample(lang, phrase.id, phrase.english)
    cache.set(key, pending)
    try {
      const result = await pending
      // A translation without audio is not worth keeping for every later visitor.
      if (result.audio_failed) cache.delete(key)
      return c.json(result)
    } catch (err) {
      cache.delete(key)
      throw err
    }
  })
}
