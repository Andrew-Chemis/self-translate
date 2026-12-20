import type { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { ApiError } from '../errors.ts'
import type { Pipeline } from '../pipeline.ts'
import { withQuota } from '../quota.ts'
import { langFrom, readBody } from '../request.ts'
import { findPhrase } from '../../shared/phrases.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'

const PREVIEW_TTL_MS = 10 * 60 * 1000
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
    if (stored) return stored
    const spec = { owner: null, caps: deps.config.exampleCaps, kind: 'example' } as const
    const result = await withQuota(deps.usage, spec, async (slot) => {
      const fresh = await pipeline.runPipeline(english, lang)
      if (fresh.audio_failed) await slot.refund()
      return fresh
    })
    if (!result.audio_failed) await deps.examples.put(lang, phraseId, result)
    return result
  }

  // Target text of examples already stored, for the sample list. Never generates, never spends a cap.
  const previews = new Map<string, { at: number; text: string | null }>()

  async function previewOf(lang: LangCode, id: string, now: number): Promise<string | null> {
    const key = `${lang}:${id}`
    const known = previews.get(key)
    if (known && now - known.at < PREVIEW_TTL_MS) return known.text
    const stored = await deps.examples.get(lang, id).catch(() => null)
    const text = stored && !stored.audio_failed ? stored.natural : null
    previews.set(key, { at: now, text })
    return text
  }

  app.post('/api/example-previews', async (c) => {
    const body = await readBody(c)
    const lang = langFrom(body.targetLang)
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, MAX_PREVIEW_IDS) : []
    const now = (deps.now ?? Date.now)()
    const out: Record<string, string> = {}
    await Promise.all(
      ids.map(async (id) => {
        const phrase = typeof id === 'string' ? findPhrase(id) : undefined
        const text = phrase ? await previewOf(lang, phrase.id, now) : null
        if (phrase && text) out[phrase.id] = text
      }),
    )
    c.header('Cache-Control', 'no-store')
    return c.json({ previews: out })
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
