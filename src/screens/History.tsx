import { useEffect, useMemo, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { AttemptRecorder } from '../components/AttemptRecorder.tsx'
import { MachineNote } from '../components/MachineNote.tsx'
import { PracticeSession } from './PracticeSession.tsx'
import { PhraseAudio, SLOW_RATE, audioErrorMessage } from '../lib/audio.ts'
import {
  deletePhrase,
  fetchAudio,
  filterPhrases,
  listPhrases,
  PAGE_SIZE,
  markPracticed,
  rowTranslation,
  setPracticeAgain,
} from '../lib/phrases.ts'

const MAX_SESSION_PHRASES = 100

function Row({
  row,
  onChange,
  onDelete,
  onError,
}: {
  row: PhraseRow
  onChange: (next: PhraseRow) => void
  onDelete: (id: string) => void
  onError: (message: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const audio = useRef<PhraseAudio | null>(null)
  const lang = LANGUAGES[row.target_lang]
  const translation = rowTranslation(row)

  useEffect(() => () => audio.current?.dispose(), [])

  // The element is created and unlocked in the tap that first needs it.
  const ensureAudio = (): PhraseAudio => {
    if (!audio.current) {
      audio.current = new PhraseAudio(() => fetchAudio(row.id))
      audio.current.unlock()
    }
    return audio.current
  }

  const play = async (rate: number) => {
    const player = ensureAudio()
    try {
      await player.play(rate)
    } catch (err) {
      onError(
        err instanceof Error && err.name !== 'NotAllowedError'
          ? err.message
          : audioErrorMessage(err),
      )
    }
  }

  const guard = (work: Promise<unknown>) =>
    work.catch((err: unknown) => onError((err as Error).message))

  return (
    <li className="card row-card">
      <p className="muted small">
        {lang.label} · {new Date(row.created_at).toLocaleDateString()}
        {row.last_practiced_at
          ? ` · practiced ${new Date(row.last_practiced_at).toLocaleDateString()}`
          : ''}
      </p>
      <p lang="en">{row.english}</p>
      <p className="target" lang={lang.bcp47}>
        {row.natural_text}
      </p>
      <MachineNote />
      <div className="row">
        <button className="btn small primary" onClick={() => void play(1)}>
          Play
        </button>
        <button className="btn small" onClick={() => void play(SLOW_RATE)}>
          Slow
        </button>
        <button className="btn small" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide details' : 'Details'}
        </button>
      </div>
      {open && (
        <div className="panel">
          <p className="literal">{translation.literal}</p>
          <ul className="gloss">
            {translation.gloss.map((g, i) => (
              <li key={`${g.word}-${i}`}>
                <span className="gloss-word" lang={lang.bcp47}>
                  {g.word}
                </span>
                {lang.hasReadings && (g.reading || g.romaji) && (
                  <span className="gloss-reading">
                    {[g.reading, g.romaji].filter(Boolean).join(' / ')}
                  </span>
                )}
                <span className="gloss-meaning">{g.meaning}</span>
              </li>
            ))}
          </ul>
          <AttemptRecorder getTarget={ensureAudio} />
        </div>
      )}
      <div className="row">
        <label className="check">
          <input
            type="checkbox"
            checked={row.practice_again}
            onChange={(e) => {
              const value = e.target.checked
              onChange({ ...row, practice_again: value })
              void guard(
                setPracticeAgain(row.id, value).catch((err: unknown) => {
                  onChange({ ...row, practice_again: !value })
                  throw err
                }),
              )
            }}
          />
          Practice again
        </label>
        <button
          className="btn small"
          onClick={() =>
            void guard(
              markPracticed(row.id).then((at) => onChange({ ...row, last_practiced_at: at })),
            )
          }
        >
          Mark practiced
        </button>
        {confirming ? (
          <button
            className="btn small danger"
            onClick={() => void guard(deletePhrase(row.id).then(() => onDelete(row.id)))}
          >
            Confirm delete
          </button>
        ) : (
          <button className="btn small" onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </div>
    </li>
  )
}

export function History() {
  const [rows, setRows] = useState<PhraseRow[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [practiceAgainOnly, setPracticeAgainOnly] = useState(false)
  const [lang, setLang] = useState<LangCode | 'all'>('all')
  const [session, setSession] = useState<PhraseRow[] | null>(null)
  const [starting, setStarting] = useState(false)

  // The filters change what the database returns, so a change starts the list over.
  useEffect(() => {
    let current = true
    listPhrases({ offset: 0, practiceAgainOnly, lang })
      .then((page) => {
        if (!current) return
        setError('')
        setRows(page.rows)
        setHasMore(page.hasMore)
      })
      .catch((err: unknown) => current && setError((err as Error).message))
    return () => {
      current = false
    }
  }, [practiceAgainOnly, lang])

  const loadMore = () => {
    if (!rows) return
    setLoadingMore(true)
    listPhrases({ offset: rows.length, practiceAgainOnly, lang })
      .then((page) => {
        setRows((all) => {
          const seen = new Set((all ?? []).map((r) => r.id))
          return [...(all ?? []), ...page.rows.filter((r) => !seen.has(r.id))]
        })
        setHasMore(page.hasMore)
      })
      .catch((err: unknown) => setError((err as Error).message))
      .finally(() => setLoadingMore(false))
  }

  const startSession = async () => {
    setStarting(true)
    setError('')
    try {
      const all: PhraseRow[] = []
      for (let offset = 0; offset < MAX_SESSION_PHRASES; offset += PAGE_SIZE) {
        const page = await listPhrases({ offset, practiceAgainOnly: true, lang })
        all.push(...page.rows)
        if (!page.hasMore) break
      }
      if (all.length === 0) setError('No phrases are flagged for practice yet.')
      else setSession(all.slice(0, MAX_SESSION_PHRASES))
    } catch (err) {
      setError((err as Error).message)
    }
    setStarting(false)
  }

  const shown = useMemo(
    () => filterPhrases(rows ?? [], { query, practiceAgainOnly: false, lang: 'all' }),
    [rows, query],
  )

  const changeFilter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setRows(null)
      set(value)
    }

  if (session) {
    return (
      <PracticeSession
        phrases={session}
        onUnflagged={(id) =>
          setRows(
            (all) =>
              all
                ?.map((r) => (r.id === id ? { ...r, practice_again: false } : r))
                .filter((r) => !practiceAgainOnly || r.id !== id) ?? null,
          )
        }
        onClose={() => setSession(null)}
      />
    )
  }

  return (
    <div>
      <section className="card">
        <h2>History</h2>
        <button className="btn" disabled={starting} onClick={() => void startSession()}>
          {starting ? 'Loading' : 'Practise flagged'}
        </button>
        <label className="field">
          <span>Search loaded phrases</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={practiceAgainOnly}
              onChange={(e) => changeFilter(setPracticeAgainOnly)(e.target.checked)}
            />
            Practice again only
          </label>
          <label className="field inline">
            <span>Language</span>
            <select
              value={lang}
              onChange={(e) => changeFilter(setLang)(e.target.value as LangCode | 'all')}
            >
              <option value="all">All</option>
              {Object.values(LANGUAGES).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {rows === null && !error && <p className="muted">Loading</p>}
      {rows !== null && shown.length === 0 && (
        <p className="muted center">
          {rows.length === 0
            ? practiceAgainOnly || lang !== 'all'
              ? 'No phrases match these filters.'
              : 'Nothing saved yet. Practice a phrase and it will show up here.'
            : 'No loaded phrases match your search.'}
        </p>
      )}
      <ul className="list">
        {shown.map((row) => (
          <Row
            key={row.id}
            row={row}
            onChange={(next) =>
              setRows((all) => all?.map((r) => (r.id === next.id ? next : r)) ?? null)
            }
            onDelete={(id) => setRows((all) => all?.filter((r) => r.id !== id) ?? null)}
            onError={setError}
          />
        ))}
      </ul>
      {hasMore && rows !== null && (
        <p className="center">
          <button className="btn" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? 'Loading' : 'Load more'}
          </button>
        </p>
      )}
    </div>
  )
}
