import { useCallback, useEffect, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { listPhrases, rowTranslation } from '../lib/phrases.ts'
import { SayIt } from './SayIt.tsx'
import { Skeleton } from './Skeleton.tsx'

function pickOther(rows: PhraseRow[], current: string | null): PhraseRow | null {
  const others = rows.length > 1 ? rows.filter((r) => r.id !== current) : rows
  return others[Math.floor(Math.random() * others.length)] ?? null
}

/** Practice-tab Say it: draws one of the learner's saved phrases, due ones first. */
export function SayItPractice({ targetLang }: { targetLang: LangCode }) {
  const [rows, setRows] = useState<PhraseRow[] | null>(null)
  const [row, setRow] = useState<PhraseRow | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    const load = async () => {
      const due = await listPhrases({
        offset: 0,
        practiceAgainOnly: false,
        lang: targetLang,
        dueAt: new Date().toISOString(),
      })
      return due.rows.length > 0
        ? due.rows
        : (await listPhrases({ offset: 0, practiceAgainOnly: false, lang: targetLang })).rows
    }
    load()
      .then((loaded) => {
        if (!current) return
        setRows(loaded)
        setRow(pickOther(loaded, null))
      })
      .catch((err: unknown) => current && setError((err as Error).message))
    return () => {
      current = false
    }
  }, [targetLang])

  const next = useCallback(() => setRow((r) => pickOther(rows ?? [], r?.id ?? null)), [rows])

  if (error) {
    return (
      <p role="alert" className="error">
        {error}
      </p>
    )
  }
  if (rows === null) return <Skeleton lines={3} />
  if (!row) {
    return (
      <p className="muted">
        No saved {LANGUAGES[targetLang].label} phrases yet. Translate one first, then come back to
        say it from English.
      </p>
    )
  }
  return (
    <SayIt
      key={row.id}
      english={row.english}
      targetLang={row.target_lang}
      translation={rowTranslation(row)}
      anonymous={false}
      savedId={row.id}
      onNext={next}
    />
  )
}
