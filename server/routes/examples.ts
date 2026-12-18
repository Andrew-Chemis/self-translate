import type { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { ApiError } from '../errors.ts'
import type { Pipeline } from '../pipeline.ts'
import { withQuota } from '../quota.ts'
import { langFrom, readBody } from '../request.ts'
import { findPhrase } from '../../shared/phrases.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'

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
