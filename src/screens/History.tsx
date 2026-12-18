import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import type { PhraseRow } from '../../shared/types.ts'
import { MachineNote } from '../components/MachineNote.tsx'
import { PhraseSession } from '../components/PhraseSession.tsx'
import { PracticeControls } from '../components/PracticeControls.tsx'
import { Segmented } from '../components/Segmented.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import { PracticeSession } from './PracticeSession.tsx'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import { usePrefs } from '../lib/prefs.tsx'
import {
  deletePhrase,
  fetchAudio,
  listPhrases,
  rowTimings,
  rowTranslation,
  searchPhrases,
} from '../lib/phrases.ts'
import { MASTERY_LABEL, isDue, masteryState, sortByDue } from '../lib/review.ts'
import { buildSentence, scriptLang, sentenceParts, type Script } from '../lib/script.ts'
import { playInMode } from '../lib/speed.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { Notice } from '../components/Notice.tsx'
import { Ruby } from '../components/Ruby.tsx'

const MAX_SESSION_PHRASES = 100

function Row({
  row,
  now,
  onChange,
  onOpen,
  onError,
}: {
  row: PhraseRow
  now: Date
  onChange: (next: PhraseRow) => void
  onOpen: () => void
  onError: (message: string) => void
}) {
  const audio = useRef<PhraseAudio | null>(null)
  const { speed, script } = usePrefs()
  const lang = LANGUAGES[row.target_lang]
  const translation = rowTranslation(row)
  const mastery = masteryState(row)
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

  return (
    <li className="row-card">
      <div className="row-meta">
        <p className="muted small">
          {lang.label} · {new Date(row.created_at).toLocaleDateString()}
          {row.last_practiced_at
            ? ` · practiced ${new Date(row.last_practiced_at).toLocaleDateString()}`
            : ''}
        </p>
        <p className="badges">
          <span className={`badge ${mastery}`}>{MASTERY_LABEL[mastery]}</span>
          {due && <span className="badge due">Due</span>}
        </p>
      </div>
      <p lang="en">{row.english}</p>
      <p className="target" lang={lang.hasReadings ? scriptLang(shown, lang.bcp47) : lang.bcp47}>
        {lang.hasReadings && shown === 'kanji'
          ? sentenceParts(row.natural_text, translation.gloss, shown).map((part, i) =>
              part.word !== null ? (
                <Ruby
                  key={i}
                  text={part.text}
                  reading={translation.gloss[part.word]?.reading ?? ''}
                />
              ) : (
                part.text
              ),
            )
          : buildSentence(row.natural_text, translation.gloss, shown)}
      </p>
      <MachineNote />
      <div className="row">
        <button className="btn small primary" onClick={() => void play()}>
          {speed === 'slow' ? 'Play slowly' : 'Play'}
        </button>
        <button className="btn small" onClick={onOpen}>
          Details
        </button>
        <PracticeControls
          id={row.id}
          again={row.practice_again}
          onAgain={(value) => onChange({ ...row, practice_again: value })}
          onPracticed={(at) =>
            onChange({ ...row, last_practiced_at: at, practice_count: row.practice_count + 1 })
          }
          onError={onError}
        />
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

/** The saved phrases, paged from the database under the language and practice-again filters. */
function useHistoryList(defaultLang: LangCode) {
  const [rows, setRows] = useState<PhraseRow[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [practiceAgainOnly, setPracticeAgainOnlyState] = useState(false)
  const [lang, setLangState] = useState<LangCode | 'all'>(defaultLang)

  // The header language is the default filter, and follows it when it changes.
  const [seenDefault, setSeenDefault] = useState(defaultLang)
  if (seenDefault !== defaultLang) {
    setSeenDefault(defaultLang)
    setLangState(defaultLang)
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

  const replaceRow = (next: PhraseRow) =>
    setRows((all) => all?.map((r) => (r.id === next.id ? next : r)) ?? null)
  const removeRow = (id: string) => setRows((all) => all?.filter((r) => r.id !== id) ?? null)

  const shown = useMemo(() => searchPhrases(rows ?? [], query), [rows, query])

  return {
    rows,
    shown,
    hasMore,
    loadingMore,
    loadMore,
    error,
    setError,
    query,
    setQuery,
    practiceAgainOnly,
    setPracticeAgainOnly: (value: boolean) => {
      setRows(null)
      setPracticeAgainOnlyState(value)
    },
    lang,
    setLang: (value: LangCode | 'all') => {
      setRows(null)
      setLangState(value)
    },
    replaceRow,
    removeRow,
  }
}

export function History({
  defaultLang,
  startReview,
  onNewSentence,
}: {
  defaultLang: LangCode
  /** Bumped by the Practice screen to open a review session straight away. */
  startReview: number
  /** Opens the Practice screen, where a new sentence is said. */
  onNewSentence: () => void
}) {
  const list = useHistoryList(defaultLang)
  const { rows, shown, lang, setError, replaceRow } = list
  const [noneDue, setNoneDue] = useState(false)
  const [session, setSession] = useState<PhraseRow[] | null>(null)
  const [starting, setStarting] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [now] = useState(() => new Date())
  const { script, setScript } = usePrefs()

  const startSession = useCallback(async () => {
    setStarting(true)
    setError('')
    setNoneDue(false)
    try {
      const page = await listPhrases({
        offset: 0,
        limit: MAX_SESSION_PHRASES,
        practiceAgainOnly: false,
        lang,
        dueAt: new Date().toISOString(),
      })
      if (page.rows.length === 0) setNoneDue(true)
      else setSession(sortByDue(page.rows))
    } catch (err) {
      setError((err as Error).message)
    }
    setStarting(false)
  }, [lang, setError])

  const startedFor = useRef(0)
  useEffect(() => {
    if (startReview > 0 && startedFor.current !== startReview) {
      startedFor.current = startReview
      void startSession()
    }
  }, [startReview, startSession])

  if (session) {
    return (
      <PracticeSession phrases={session} onUpdated={replaceRow} onClose={() => setSession(null)} />
    )
  }

  const opened = openId === null ? undefined : rows?.find((r) => r.id === openId)
  if (opened) {
    return (
      <Detail
        row={opened}
        onBack={() => setOpenId(null)}
        onChange={replaceRow}
        onDelete={(id) => {
          list.removeRow(id)
          setOpenId(null)
        }}
        onError={setError}
      />
    )
  }

  const newSentence = (
    <button className="btn primary" onClick={onNewSentence}>
      Say a new sentence
    </button>
  )
  const nothingSaved = rows !== null && rows.length === 0 && !list.practiceAgainOnly && !list.query

  return (
    <div>
      <section className="card">
        <div className="titlerow">
          <h2>History</h2>
          {!nothingSaved && (
            <button className="btn primary" disabled={starting} onClick={() => void startSession()}>
              {starting ? 'Loading' : 'Review due phrases'}
            </button>
          )}
        </div>
        {noneDue && (
          <EmptyState title="Nothing is due right now." action={newSentence}>
            Check back later, or say a new sentence to practice more.
          </EmptyState>
        )}
        {nothingSaved ? (
          <EmptyState title="Nothing saved yet." action={newSentence}>
            Practice a phrase and it will show up here.
          </EmptyState>
        ) : (
          <HistoryFilters list={list} lang={lang} script={script} setScript={setScript} />
        )}
      </section>

      {list.error && (
        <p role="alert" className="error">
          {list.error}
        </p>
      )}
      {rows === null && !list.error && <Skeleton lines={4} />}
      {rows !== null && shown.length === 0 && !nothingSaved && (
        <p className="muted center">{emptyMessage(rows.length === 0)}</p>
      )}
      <ul className="list">
        {shown.map((row) => (
          <Row
            key={row.id}
            row={row}
            now={now}
            onChange={replaceRow}
            onOpen={() => setOpenId(row.id)}
            onError={setError}
          />
        ))}
      </ul>
      {list.hasMore && rows !== null && (
        <p className="center">
          <button className="btn" disabled={list.loadingMore} onClick={list.loadMore}>
            {list.loadingMore ? 'Loading' : 'Load more'}
          </button>
        </p>
      )}
    </div>
  )
}

function emptyMessage(nothingLoaded: boolean): string {
  return nothingLoaded ? 'No phrases match these filters.' : 'No loaded phrases match your search.'
}

function HistoryFilters({
  list,
  lang,
  script,
  setScript,
}: {
  list: ReturnType<typeof useHistoryList>
  lang: LangCode | 'all'
  script: Script
  setScript: (script: Script) => void
}) {
  return (
    <>
      <label className="field">
        <span>Search loaded phrases</span>
        <input type="search" value={list.query} onChange={(e) => list.setQuery(e.target.value)} />
      </label>
      <div className="row">
        <label className="check">
          <input
            type="checkbox"
            checked={list.practiceAgainOnly}
            onChange={(e) => list.setPracticeAgainOnly(e.target.checked)}
          />
          Practice again only
        </label>
        <label className="field inline">
          <span>Language</span>
          <select value={lang} onChange={(e) => list.setLang(e.target.value as LangCode | 'all')}>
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
    </>
  )
}
