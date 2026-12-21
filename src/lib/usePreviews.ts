import { useEffect, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { getExamplePreviews } from './api.ts'
import { scriptLang, type Script } from '../../shared/script.ts'

/** What the server said about one example, and when; a miss is asked again after `MISS_TTL_MS`. */
interface Preview {
  at: number
  text: string | null
  kana?: string
  romaji?: string
}
/** Target text of examples the server holds, by `lang:id`. */
const previewCache = new Map<string, Preview>()
const MISS_TTL_MS = 30_000

function known(lang: LangCode, id: string): Preview | undefined {
  const hit = previewCache.get(`${lang}:${id}`)
  return hit && (hit.text !== null || Date.now() - hit.at < MISS_TTL_MS) ? hit : undefined
}

/** The target text under each sample row, in the chosen script. A failure leaves the lines empty. */
export function usePreviews(
  ids: readonly string[],
  lang: LangCode,
  script: Script,
): Record<string, { text: string; lang: string }> {
  const [, bump] = useState(0)
  const wanted = ids.join(',')
  useEffect(() => {
    const missing = wanted.split(',').filter((id) => !known(lang, id))
    if (missing.length === 0) return
    let current = true
    getExamplePreviews(missing, lang)
      .then(({ previews, readings }) => {
        const at = Date.now()
        for (const id of missing) {
          previewCache.set(`${lang}:${id}`, { at, text: previews[id] ?? null, ...readings[id] })
        }
      })
      // A failed request is not an answer, so nothing is remembered and the next visit asks again.
      .catch(() => {})
      .finally(() => current && bump((n) => n + 1))
    return () => {
      current = false
    }
  }, [wanted, lang])
  const out: Record<string, { text: string; lang: string }> = {}
  for (const id of ids) {
    const hit = known(lang, id)
    if (!hit?.text) continue
    const tag = LANGUAGES[lang].bcp47
    const form = lang === 'ja' && script !== 'kanji' ? hit[script] : hit.text
    if (form) out[id] = { text: form, lang: scriptLang(lang === 'ja' ? script : 'kanji', tag) }
  }
  return out
}
