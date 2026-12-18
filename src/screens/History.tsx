import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { MachineNote } from '../components/MachineNote.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { Segmented } from '../components/Segmented.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import { PracticeSession } from './PracticeSession.tsx'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import { usePrefs } from '../lib/prefs.tsx'
import {
  deletePhrase,
  fetchAudio,
  filterPhrases,
  listPhrases,
  PAGE_SIZE,
  markPracticed,
  rowTimings,
  rowTranslation,
  setPracticeAgain,
} from '../lib/phrases.ts'
import { MASTERY_LABEL, isDue, masteryState, sortByDue } from '../lib/review.ts'
import { buildSentence, scriptLang } from '../lib/script.ts'
import { playInMode } from '../lib/speed.ts'
import { Notice } from '../components/Notice.tsx'

const MAX_SESSION_PHRASES = 100

function Row({
  row,
  onChange,
  onOpen,
  onError,
}: {
  row: PhraseRow
  onChange: (next: PhraseRow) => void
  onOpen: () => void
  onError: (message: string) => void
}) {
  const audio = useRef<PhraseAudio | null>(null)
  const { speed, script } = usePrefs()
  const lang = LANGUAGES[row.target_lang]
  const translation = rowTranslation(row)
  const mastery = masteryState(row)
  const [now] = useState(() => new Date())
  const due = isDue(row, now)
  const shown = lang.hasReadings ? script : 'kanji'

  useEffect(() => () => audio.current?.dispose(), [])

  // The element is created and unlocked in the tap that first needs it.
  const ensureAudio = (): PhraseAudio => {
    if (!audio.current) {
      audio.current = new PhraseAudio(() => fetchAudio(row.id))
      audio.current.unlock()
    }
    return audio.current
  }

  const play = async () => {
    const player = ensureAudio()
    try {
      await playInMode(player, speed, null)
    } catch (err) {
      onError(audioErrorMessage(err))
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
      <p>
        <span className={`badge ${mastery}`}>{MASTERY_LABEL[mastery]}</span>
        {due && <span className="badge due">Due</span>}
      </p>
      <p lang="en">{row.english}</p>
      <p className="target" lang={lang.hasReadings ? scriptLang(shown, lang.bcp47) : lang.bcp47}>
        {buildSentence(row.natural_text, translation.gloss, shown)}
      </p>
      <MachineNote />
      <div className="row">
        <button className="btn small primary" onClick={() => void play()}>
          {speed === 'slow' ? 'Play slowly' : 'Play'}
        </button>
        <button className="btn small" onClick={onOpen}>
          Details
        </button>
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
              markPracticed(row.id).then((at) =>
                onChange({
                  ...row,
                  last_practiced_at: at,
                  practice_count: row.practice_count + 1,
                }),
              ),
            )
          }
        >
          Mark practiced
        </button>
      </div>
    </li>
  )
}

function Detail({
  row,
  onBack,
  onChange,
  onDelete,
  onError,
}: {
  row: PhraseRow
  onBack: () => void
  onChange: (next: PhraseRow) => void
  onDelete: (id: string) => void
  onError: (message: string) => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div>
      <div className="detail-head">
        <button className="btn small" onClick={onBack}>
          {'< History'}
        </button>
        {confirming ? (
          <span className="detail-actions">
            <button
              className="btn small danger"
              onClick={() =>
                void deletePhrase(row.id)
                  .then(() => onDelete(row.id))
                  .catch((err: unknown) => onError((err as Error).message))
              }
            >
              Confirm delete
            </button>
            <button className="btn small" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </span>
        ) : (
          <button className="btn small danger" onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </div>
      <PhraseSession
        english={row.english}
        targetLang={row.target_lang}
        translation={rowTranslation(row)}
        timings={rowTimings(row)}
        getAudio={() => fetchAudio(row.id)}
        practiceId={row.id}
        focusOnMount
        onPracticed={() =>
          onChange({
            ...row,
            last_practiced_at: new Date().toISOString(),
            practice_count: row.practice_count + 1,
          })
        }
      />
    </div>
  )
}

export function History({
  defaultLang,
  startReview,
}: {
  defaultLang: LangCode
  /** Bumped by the Practice screen to open a review session straight away. */
  startReview: number
}) {
  const [rows, setRows] = useState<PhraseRow[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [practiceAgainOnly, setPracticeAgainOnly] = useState(false)
  const [lang, setLang] = useState<LangCode | 'all'>(defaultLang)
  const [session, setSession] = useState<PhraseRow[] | null>(null)
  const [starting, setStarting] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const { script, setScript } = usePrefs()

  // The header language is the default filter, and follows it when it changes.
  const [seenDefault, setSeenDefault] = useState(defaultLang)
  if (seenDefault !== defaultLang) {
    setSeenDefault(defaultLang)
    setLang(defaultLang)
    setRows(null)
  }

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

  const startSession = useCallback(async () => {
    setStarting(true)
    setError('')
    setNotice('')
    try {
      const dueAt = new Date().toISOString()
      const all: PhraseRow[] = []
      for (let offset = 0; offset < MAX_SESSION_PHRASES; offset += PAGE_SIZE) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- each page tells whether another exists
        const page = await listPhrases({ offset, practiceAgainOnly: false, lang, dueAt })
        all.push(...page.rows)
        if (!page.hasMore) break
      }
      if (all.length === 0) setNotice('No phrases are due right now. Check back later.')
      else setSession(sortByDue(all).slice(0, MAX_SESSION_PHRASES))
    } catch (err) {
      setError((err as Error).message)
    }
    setStarting(false)
  }, [lang])

  const startedFor = useRef(0)
  useEffect(() => {
    if (startReview > 0 && startedFor.current !== startReview) {
      startedFor.current = startReview
      void startSession()
    }
  }, [startReview, startSession])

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
        onUpdated={(next) =>
          setRows((all) => all?.map((r) => (r.id === next.id ? next : r)) ?? null)
        }
        onClose={() => setSession(null)}
      />
    )
  }

  const opened = openId === null ? undefined : rows?.find((r) => r.id === openId)
  if (opened) {
    return (
      <Detail
        row={opened}
        onBack={() => setOpenId(null)}
        onChange={(next) =>
          setRows((all) => all?.map((r) => (r.id === next.id ? next : r)) ?? null)
        }
        onDelete={(id) => {
          setRows((all) => all?.filter((r) => r.id !== id) ?? null)
          setOpenId(null)
        }}
        onError={setError}
      />
    )
  }

  return (
    <div>
      <section className="card">
        <h2>History</h2>
        <button className="btn" disabled={starting} onClick={() => void startSession()}>
          {starting ? 'Loading' : 'Review due phrases'}
        </button>
        {notice && <Notice>{notice}</Notice>}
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
        {lang !== 'es' && (
          <Segmented
            label="Writing"
            className="script-toggle"
            value={script}
            onSelect={setScript}
            options={[
              { value: 'kanji', label: '漢字', lang: 'ja', name: 'Kanji' },
              { value: 'kana', label: 'かな', lang: 'ja', name: 'Kana' },
              { value: 'romaji', label: 'abc', name: 'Romaji' },
            ]}
          />
        )}
      </section>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {rows === null && !error && <Skeleton lines={4} />}
      {rows !== null && shown.length === 0 && (
        <p className="muted center">
          {emptyMessage(rows.length === 0, practiceAgainOnly || lang !== 'all')}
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
            onOpen={() => setOpenId(row.id)}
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

function emptyMessage(nothingLoaded: boolean, filtered: boolean): string {
  if (!nothingLoaded) return 'No loaded phrases match your search.'
  return filtered
    ? 'No phrases match these filters.'
    : 'Nothing saved yet. Practice a phrase and it will show up here.'
}
