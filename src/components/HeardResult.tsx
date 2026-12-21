import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { hasJapanese } from '../../shared/sounds.ts'
import type { PhraseResult, Translation } from '../../shared/types.ts'
import { createPhrase, retryAudio } from '../lib/api.ts'
import { PhraseAudio, audioErrorMessage } from '../lib/audio.ts'
import { compareSentences, missingParts, type CompareUnit } from '../lib/compare.ts'
import { errorCodeOf, errorMessage } from '../lib/errors.ts'
import { ownPhraseKey } from '../lib/learnKey.ts'
import { resultTranslation } from '../lib/phrases.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { scriptLang, sentenceParts, typedLang, type Script } from '../lib/script.ts'
import { playInMode } from '../lib/speed.ts'
import { useAlive } from '../lib/useAlive.ts'
import { BackChevron } from './BackChevron.tsx'
import { CheckIcon, PlayGlyph } from './Icons.tsx'
import { Notice } from './Notice.tsx'
import { ResultView } from './PracticePanel.tsx'
import { Ruby } from './Ruby.tsx'
import { ScriptSwitch } from './ScriptSwitch.tsx'
import { SignUpPrompt } from './SignUpPrompt.tsx'
import { StatusLine } from './StatusLine.tsx'
import { WordMarks } from './WordMarks.tsx'

/** Something said or typed in the target language, with what it means. */
export interface Heard {
  /** The transcript or the typed text, as it was. */
  raw: string
  typed: boolean
  english: string
  /** The model's writing of what was said, with its gloss. */
  translation: Translation
  /** The natural way to say the English; the same sentence when it was already fine. */
  corrected: Translation
}

interface Failure {
  message: string
  code: string
}

const failureOf = (err: unknown): Failure => ({
  message: errorMessage(err),
  code: errorCodeOf(err),
})

/** The key progress on a phrase is kept under; none for a signed-in learner's unsaved one. */
function keyOf(result: PhraseResult, anonymous: boolean): string | undefined {
  if (anonymous) return ownPhraseKey(result.natural)
  return result.saved && result.id ? result.id : undefined
}

const compare = (
  result: PhraseResult,
  heard: Heard,
  script: Script = 'kanji',
): ReturnType<typeof compareSentences> =>
  compareSentences(
    result.target_lang,
    { text: heard.raw, translation: heard.translation },
    resultTranslation(result),
    script,
  )

/**
 * Keeps the natural sentence and rates its words: those the learner did not say are missed.
 * Resolves to whether any miss was saved.
 */
async function recordSaid(
  result: PhraseResult,
  heard: Heard,
  anonymous: boolean,
): Promise<boolean> {
  const key = keyOf(result, anonymous)
  if (!key) return false
  const lang = result.target_lang
  const translation = resultTranslation(result)
  const { missedWords, percent } = compare(result, heard)
  try {
    const learn = await import('../lib/learn.ts')
    if (anonymous) {
      await learn.rememberPhrase({
        key,
        lang,
        english: result.english,
        translation,
        timings: result.timings,
        getAudio: () => Promise.resolve(result.audio_mp3),
      })
    }
    const recorded = await learn.recordMeantAttempt(learn.learnStore(anonymous), {
      lang,
      phraseKey: key,
      translation,
      missedWords: new Set(missedWords),
      matchPercent: percent,
    })
    return recorded.missed.length > 0
  } catch {
    return false
  }
}

/** The result screens after speaking the target language: confirm, then keep it or correct it. */
export function HeardResult({
  targetLang,
  anonymous,
  heard,
  onBack,
  onRetake,
  onSignUp,
}: {
  targetLang: LangCode
  anonymous: boolean
  heard: Heard
  onBack: () => void
  /** Back to say or edit it again; nothing is recorded. */
  onRetake: () => void
  onSignUp: () => void
}) {
  const [answer, setAnswer] = useState<'ask' | 'no'>('ask')
  const [kept, setKept] = useState<PhraseResult | null>(null)
  const [recorded, setRecorded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const alive = useAlive()

  const yes = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const result = await retryAudio(
        { ...heard.corrected, english: heard.english, target_lang: targetLang },
        { anonymous },
      )
      if (!alive.current) return
      setKept(result)
      window.scrollTo?.(0, 0)
      void recordSaid(result, heard, anonymous).then((saved) => alive.current && setRecorded(saved))
    } catch (err) {
      if (!alive.current) return
      setFailure(failureOf(err))
    }
    setBusy(false)
  }

  if (kept) {
    const props = { result: kept, anonymous, onResult: setKept }
    const learnKey = anonymous ? ownPhraseKey(kept.natural) : undefined
    if (!compare(kept, heard).differs) {
      return <ResultView {...props} onBack={onBack} learnKey={learnKey} />
    }
    return (
      <div>
        <div className="mode-row">
          <BackChevron onBack={onBack} />
        </div>
        <Comparison
          heard={heard}
          result={kept}
          naturalLabel="A more natural way"
          recorded={recorded}
        />
        <ResultView {...props} learnKey={learnKey} focus={false} />
      </div>
    )
  }
  if (answer === 'no') {
    return (
      <Meant
        targetLang={targetLang}
        anonymous={anonymous}
        heard={heard}
        onBack={onBack}
        onSignUp={onSignUp}
      />
    )
  }

  return (
    <div>
      <div className="mode-row">
        <BackChevron onBack={onBack} />
      </div>
      <HeardStage targetLang={targetLang} heard={heard} onRetake={onRetake} />
      <p className="muted small heard-note">
        {heard.typed
          ? 'Machine translation of what you typed.'
          : 'Machine translation of what the speech check heard.'}
      </p>
      <p className="question" id="meant-question">
        Is that what you meant to say?
      </p>
      {/* A named pair of answers; a fieldset would add its own border and min-width. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div className="answers" role="group" aria-labelledby="meant-question">
        <button className="btn tone tone-check" disabled={busy} onClick={() => void yes()}>
          <CheckIcon />
          Yes, that&apos;s it
        </button>
        <button className="btn" disabled={busy} onClick={() => setAnswer('no')}>
          No, I meant something else
        </button>
      </div>
      <StatusLine className="after-answers">
        {busy
          ? 'Making the audio'
          : `Yes is about meaning, not grammar. Yes ${
              anonymous ? 'keeps it on this device' : 'saves it'
            } to practice.`}
      </StatusLine>
      {failure && <Notice kind="error">{failure.message}</Notice>}
      {anonymous && failure?.code === 'cap_anonymous' && <SignUpPrompt onSignUp={onSignUp} />}
    </div>
  )
}

/** A sentence's letters and digits, so added punctuation does not count as a rewrite. */
const letters = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '')

/** What was heard or typed, as it was, how it was read if that differs, and its English. */
function HeardStage({
  targetLang,
  heard,
  onRetake,
}: {
  targetLang: LangCode
  heard: Heard
  onRetake: () => void
}) {
  const lang = LANGUAGES[targetLang]
  const prefs = usePrefs()
  const script: Script = lang.hasReadings ? prefs.script : 'kanji'
  const { natural, gloss } = heard.translation
  const rewritten = letters(heard.raw) !== letters(natural)
  const stage = useRef<HTMLDivElement | null>(null)
  useEffect(() => stage.current?.focus({ preventScroll: true }), [])

  const read = sentenceParts(natural, gloss, script).map((part, i) =>
    lang.hasReadings && script === 'kanji' && part.word !== null ? (
      <Ruby key={i} text={part.text} reading={gloss[part.word]?.reading ?? ''} />
    ) : (
      <span key={i}>{part.text}</span>
    ),
  )

  return (
    <div className="stage" ref={stage} tabIndex={-1}>
      <div className="heard-top">
        <div className="heard-label">
          <p className="panel-label">{heard.typed ? 'You typed' : 'Heard as'}</p>
          <button className="btn small" onClick={onRetake}>
            {heard.typed ? 'Edit' : 'Try again'}
          </button>
        </div>
        {lang.hasReadings && <ScriptSwitch value={script} onSelect={prefs.setScript} />}
      </div>
      {rewritten ? (
        <>
          <p className="target heard-target" lang={typedLang(targetLang, heard.raw)}>
            {heard.raw}
          </p>
          <p className="panel-label read-as">Read as</p>
          <p className="target heard-read" lang={scriptLang(script, lang.bcp47)}>
            {read}
          </p>
        </>
      ) : (
        <p className="target heard-target" lang={scriptLang(script, lang.bcp47)}>
          {read}
        </p>
      )}
      <p className="panel-label means">It means</p>
      <p className="meaning" lang="en">
        {heard.english}
      </p>
    </div>
  )
}

/** After No: the learner says in English what they meant, and sees how to say that. */
function Meant({
  targetLang,
  anonymous,
  heard,
  onBack,
  onSignUp,
}: {
  targetLang: LangCode
  anonymous: boolean
  heard: Heard
  onBack: () => void
  onSignUp: () => void
}) {
  const [text, setText] = useState('')
  const [asked, setAsked] = useState('')
  const [result, setResult] = useState<PhraseResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [saved, setSaved] = useState(false)
  const recorded = useRef(false)
  const field = useRef<HTMLTextAreaElement | null>(null)
  const alive = useAlive()
  const value = text.trim()
  const open = result === null

  // The button that was tapped is gone, so focus goes to the box that replaced it.
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true })
  }, [open])

  // A signed-in phrase has no id until it is saved, which a failed voice delays until the retry.
  const keep = (next: PhraseResult) => {
    if (!alive.current) return
    setResult(next)
    if (recorded.current || !keyOf(next, anonymous)) return
    recorded.current = true
    void recordSaid(next, heard, anonymous).then((misses) => alive.current && setSaved(misses))
  }

  const show = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const next = await createPhrase(value, targetLang, { anonymous })
      if (!alive.current) return
      setAsked(value)
      setSaved(false)
      recorded.current = false
      keep(next)
    } catch (err) {
      if (!alive.current) return
      setFailure(failureOf(err))
    }
    setBusy(false)
  }

  return (
    <div className="meant">
      <div className="mode-row">
        <BackChevron onBack={onBack} />
      </div>
      {result ? (
        <div className="meant-line">
          <p>
            <span className="muted">You meant:</span> <span lang="en">{asked}</span>
          </p>
          <button className="btn small" onClick={() => setResult(null)}>
            Change
          </button>
        </div>
      ) : (
        <>
          <p className="meant-heard">
            <span className="muted">{heard.typed ? 'You typed' : 'Heard as'}:</span>{' '}
            <span lang={typedLang(targetLang, heard.raw)}>{heard.raw}</span>
          </p>
          <label className="field">
            <span>What did you mean? (in English)</span>
            <textarea
              ref={field}
              value={text}
              rows={2}
              maxLength={MAX_ENGLISH_CHARS}
              readOnly={busy}
              placeholder="Type what you meant in English"
              onChange={(e) => {
                setText(e.target.value)
                setFailure(null)
              }}
            />
          </label>
          <button
            className="btn primary wide"
            disabled={busy || !value}
            onClick={() => void show()}
          >
            Show me how to say it
          </button>
          <StatusLine className="center">{busy ? 'Finding how to say it' : ''}</StatusLine>
        </>
      )}
      {failure && <Notice kind="error">{failure.message}</Notice>}
      {anonymous && failure?.code === 'cap_anonymous' && <SignUpPrompt onSignUp={onSignUp} />}
      {result && (
        <>
          <Comparison
            key={result.natural}
            heard={heard}
            result={result}
            naturalLabel="To say that"
            recorded={saved}
          />
          <ResultView
            result={result}
            anonymous={anonymous}
            onResult={keep}
            learnKey={anonymous ? ownPhraseKey(result.natural) : undefined}
            focus={false}
          />
        </>
      )}
    </div>
  )
}

const marksOf = (units: readonly CompareUnit[]) =>
  units.map(({ text, status }) => ({
    text,
    matched: status === null ? null : status === 'kept' || status === 'moved',
    moved: status === 'moved',
  }))

/** Plays the natural sentence from the comparison itself, without scrolling to the card. */
function PlayNatural({ result }: { result: PhraseResult }) {
  const { speed } = usePrefs()
  const player = useRef<PhraseAudio | null>(null)
  const [error, setError] = useState('')
  useEffect(
    () => () => {
      player.current?.dispose()
      player.current = null
    },
    [],
  )
  const play = () => {
    const audio = (player.current ??= new PhraseAudio(() => Promise.resolve(result.audio_mp3)))
    audio.unlock()
    setError('')
    playInMode(audio, speed, null).catch((err: unknown) => setError(audioErrorMessage(err)))
  }
  return (
    <>
      <button className="btn small iconed" disabled={!result.audio_mp3} onClick={play}>
        <span className="seg-icon" aria-hidden="true">
          <PlayGlyph />
        </span>
        Play it
      </button>
      {error && <Notice kind="error">{error}</Notice>}
    </>
  )
}

/** What the learner said beside the natural way to say what they meant. */
function Comparison({
  heard,
  result,
  naturalLabel,
  recorded,
}: {
  heard: Heard
  result: PhraseResult
  naturalLabel: string
  /** The misses are in Today's session. */
  recorded: boolean
}) {
  const targetLang = result.target_lang
  const lang = LANGUAGES[targetLang]
  const prefs = usePrefs()
  const script: Script = lang.hasReadings ? prefs.script : 'kanji'
  const tag = scriptLang(script, lang.bcp47)
  const { said, natural } = compare(result, heard, script)
  const missing = missingParts(targetLang, natural)
  const statuses = new Set([...said, ...natural].map((u) => u.status))
  const moved = statuses.has('moved')
  const different = statuses.has('extra') || statuses.has('missing')
  // Romaji has no Japanese to hold against it, so the row shows how it was read.
  let saidLabel = heard.typed ? 'You typed' : 'Heard as'
  if (lang.hasReadings && !hasJapanese(heard.raw)) saidLabel = 'Read as'
  const panel = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    // A frame later the record bar of the card below has its height, which the scroll clears.
    const frame = requestAnimationFrame(() => {
      panel.current?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    })
    panel.current?.focus({ preventScroll: true })
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <>
      <div className="stage compare" ref={panel} tabIndex={-1}>
        <div className="cmp-row">
          <p className="panel-label">{saidLabel}</p>
          <WordMarks
            words={marksOf(said)}
            lang={tag}
            showMisses
            compare
            missLabel="not in the other sentence"
          />
        </div>
        <div className="cmp-row">
          <div className="cmp-head">
            <p className="panel-label">{naturalLabel}</p>
            <PlayNatural result={result} />
          </div>
          <WordMarks words={marksOf(natural)} lang={tag} showMisses compare missLabel="missing" />
        </div>
        <p className="legend muted small cmp-legend">
          <span>
            <i aria-hidden="true" />
            Solid line: kept
          </span>
          {moved && (
            <span>
              <i className="dotted" aria-hidden="true" />
              Dotted line: different order
            </span>
          )}
          {different && (
            <span>
              <i className="dashed" aria-hidden="true" />
              Dashed line: missing or different
            </span>
          )}
        </p>
      </div>
      <p className="small missing-line">
        {missing.length === 0 ? (
          `No word is missing from what you ${heard.typed ? 'typed' : 'said'}.`
        ) : (
          <>
            Missing:{' '}
            {missing.map((m, i) => (
              <span key={i}>
                {i > 0 && '; '}
                <span lang={tag}>{m.text}</span>
                {m.note && ` (${m.note})`}
              </span>
            ))}
            .{recorded && ` ${missing.length > 1 ? 'They go' : 'It goes'} to Today.`}
          </>
        )}
      </p>
    </>
  )
}
