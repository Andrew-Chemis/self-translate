import { useEffect, useState } from 'react'
import type { LangCode } from '../../shared/languages.ts'
import { streakOf } from '../lib/companion.ts'
import { loadDue } from '../lib/dueCount.ts'
import { learnStore } from '../lib/learn.ts'
import { loadProgress } from '../lib/phrases.ts'

interface Loaded {
  saved: number
  due: number
  streak: number
}

/**
 * Mount it with key={lang}. A signed-in learner's saved sentences, due count and streak as one
 * line that opens Today. It renders nothing until the numbers arrive, inside a line that is
 * always mounted.
 */
export function ProgressLine({ lang, onToday }: { lang: LangCode; onToday: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let current = true
    const today = new Date()
    Promise.all([loadProgress(lang), loadDue(lang, false, today), learnStore(false).finishedDays()])
      .then(([progress, due, days]) => {
        if (current)
          setLoaded({ saved: progress.total, due: due.total, streak: streakOf(days, today) })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [lang])

  if (!loaded) return null
  if (loaded.saved === 0 && loaded.due === 0)
    return <>Nothing saved yet. Say a sentence to start.</>
  return (
    <button className="link status-link" onClick={onToday}>
      {loaded.saved} saved · {loaded.due} due · {loaded.streak}-day streak
    </button>
  )
}
