import { useEffect, useMemo, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { PhraseAudio, SLOW_RATE, audioErrorMessage } from '../lib/audio.ts'
import {
  deletePhrase,
  fetchAudio,
  filterPhrases,
  listPhrases,
  markPracticed,
  rowTranslation,
  setPracticeAgain,
} from '../lib/phrases.ts'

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

  const play = async (rate: number) => {
    audio.current ??= new PhraseAudio(() => fetchAudio(row.id))
    try {
      await audio.current.play(rate)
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
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [practiceAgainOnly, setPracticeAgainOnly] = useState(false)
  const [lang, setLang] = useState<LangCode | 'all'>('all')

  useEffect(() => {
    listPhrases()
      .then(setRows)
      .catch((err: unknown) => setError((err as Error).message))
  }, [])

  const shown = useMemo(
    () => filterPhrases(rows ?? [], { query, practiceAgainOnly, lang }),
    [rows, query, practiceAgainOnly, lang],
  )

  return (
    <div>
      <section className="card">
        <h2>History</h2>
        <label className="field">
          <span>Search</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={practiceAgainOnly}
              onChange={(e) => setPracticeAgainOnly(e.target.checked)}
            />
            Practice again only
          </label>
          <label className="field inline">
            <span>Language</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as LangCode | 'all')}>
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
            ? 'Nothing saved yet. Practice a phrase and it will show up here.'
            : 'No phrases match.'}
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
    </div>
  )
}
