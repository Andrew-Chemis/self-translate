import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { scoreMatch } from '../../shared/match.ts'
import type { PhraseResult, Translation } from '../../shared/types.ts'
import { createPhrase, retryAudio } from '../lib/api.ts'
import { compareUnits, missingParts, type CompareUnit } from '../lib/compare.ts'
import { errorCodeOf, errorMessage } from '../lib/errors.ts'
import { ownPhraseKey } from '../lib/learnKey.ts'
import { resultTranslation } from '../lib/phrases.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { scriptLang, sentenceParts, type Script } from '../lib/script.ts'
import { BackChevron } from './BackChevron.tsx'
import { CheckIcon } from './Icons.tsx'
import { Notice } from './Notice.tsx'
import { ResultView } from './PracticePanel.tsx'
import { Ruby } from './Ruby.tsx'
import { ScriptSwitch } from './ScriptSwitch.tsx'
import { SignUpPrompt } from './SignUpPrompt.tsx'
import { StatusLine } from './StatusLine.tsx'
import { WordMarks } from './WordMarks.tsx'

/** Something said or typed in the target language, with what it means. */
export interface Heard {
  translation: Translation
  english: string
  typed: boolean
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

/**
 * Records `said` as a spoken or typed try at the phrase: its words the learner had are heard and
 * the others are missed. Resolves to whether it was saved.
 */
async function recordSaid(
  result: PhraseResult,
  said: string,
  { anonymous, typed }: { anonymous: boolean; typed: boolean },
): Promise<boolean> {
  const key = keyOf(result, anonymous)
  if (!key) return false
  const lang = result.target_lang
  const translation = resultTranslation(result)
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
    await learn.recordFullAttempt(learn.learnStore(anonymous), {
      lang,
      phraseKey: key,
      translation,
      transcript: said,
      matchPercent: scoreMatch(lang, translation, said).percent,
      typed,
    })
    return true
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
  onSignUp,
}: {
  targetLang: LangCode
  anonymous: boolean
  heard: Heard
  onBack: () => void
  onSignUp: () => void
}) {
  const [answer, setAnswer] = useState<'ask' | 'no'>('ask')
  const [kept, setKept] = useState<PhraseResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)

  const yes = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const { translation, english, typed } = heard
      const result = await retryAudio(
        { ...translation, english, target_lang: targetLang },
        { anonymous },
      )
      setKept(result)
      window.scrollTo?.(0, 0)
      // Confirmed, so every word of it counts as produced.
      void recordSaid(result, result.natural, { anonymous, typed })
    } catch (err) {
      setFailure(failureOf(err))
    }
    setBusy(false)
  }

  if (kept) {
    return (
      <ResultView
        result={kept}
        anonymous={anonymous}
        onResult={setKept}
        onBack={onBack}
        learnKey={anonymous ? ownPhraseKey(kept.natural) : undefined}
      />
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
      <HeardStage targetLang={targetLang} heard={heard} />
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
          : 'Yes saves it to practice. No lets you tell us what you meant.'}
      </StatusLine>
      {failure && <Notice kind="error">{failure.message}</Notice>}
      {anonymous && failure?.code === 'cap_anonymous' && <SignUpPrompt onSignUp={onSignUp} />}
    </div>
  )
}

/** What was heard or typed, in the chosen writing, and its English. */
function HeardStage({ targetLang, heard }: { targetLang: LangCode; heard: Heard }) {
  const lang = LANGUAGES[targetLang]
  const prefs = usePrefs()
  const script: Script = lang.hasReadings ? prefs.script : 'kanji'
  const { natural, gloss } = heard.translation
  const stage = useRef<HTMLDivElement | null>(null)
  useEffect(() => stage.current?.focus({ preventScroll: true }), [])

  return (
    <div className="stage" ref={stage} tabIndex={-1}>
      <div className="panel-row">
        <p className="panel-label">{heard.typed ? 'You typed' : 'Heard as'}</p>
        {lang.hasReadings && <ScriptSwitch value={script} onSelect={prefs.setScript} />}
      </div>
      <p className="target heard-target" lang={scriptLang(script, lang.bcp47)}>
        {sentenceParts(natural, gloss, script).map((part, i) =>
          lang.hasReadings && script === 'kanji' && part.word !== null ? (
            <Ruby key={i} text={part.text} reading={gloss[part.word]?.reading ?? ''} />
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </p>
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
  const [text, setText] = useState(heard.english)
  const [asked, setAsked] = useState(heard.english)
  const [result, setResult] = useState<PhraseResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [saved, setSaved] = useState(false)
  const value = text.trim()

  const show = async () => {
    setBusy(true)
    setFailure(null)
    setSaved(false)
    setResult(null)
    try {
      const next = await createPhrase(value, targetLang, { anonymous })
      setAsked(value)
      setResult(next)
      const said = heard.translation.natural
      void recordSaid(next, said, { anonymous, typed: heard.typed }).then(setSaved)
    } catch (err) {
      setFailure(failureOf(err))
    }
    setBusy(false)
  }

  return (
    <div className="meant">
      <div className="mode-row">
        <BackChevron onBack={onBack} />
      </div>
      <label className="field">
        <span>What did you mean? (in English)</span>
        <textarea
          value={text}
          rows={2}
          maxLength={MAX_ENGLISH_CHARS}
          readOnly={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button
        className="btn primary wide"
        disabled={busy || !value || value === asked}
        onClick={() => void show()}
      >
        Show me how to say it
      </button>
      <StatusLine className="center">{busy ? 'Finding how to say it' : ''}</StatusLine>
      {failure && <Notice kind="error">{failure.message}</Notice>}
      {anonymous && failure?.code === 'cap_anonymous' && <SignUpPrompt onSignUp={onSignUp} />}
      {result && (
        <>
          <Comparison
            key={result.natural}
            targetLang={targetLang}
            said={heard.translation}
            correct={resultTranslation(result)}
            saved={saved}
          />
          <ResultView
            result={result}
            anonymous={anonymous}
            onResult={setResult}
            learnKey={anonymous ? ownPhraseKey(result.natural) : undefined}
            focus={false}
          />
        </>
      )}
    </div>
  )
}

const marksOf = (units: readonly CompareUnit[]) =>
  units.map(({ text, matched }) => ({ text, matched }))

/** What the learner said beside how to say what they meant. */
function Comparison({
  targetLang,
  said,
  correct,
  saved,
}: {
  targetLang: LangCode
  said: Translation
  correct: Translation
  /** The misses are in Today's session. */
  saved: boolean
}) {
  const lang = LANGUAGES[targetLang]
  const prefs = usePrefs()
  const script: Script = lang.hasReadings ? prefs.script : 'kanji'
  const tag = scriptLang(script, lang.bcp47)
  const yours = compareUnits(targetLang, said, correct.natural, script)
  const theirs = compareUnits(targetLang, correct, said.natural, script)
  const missing = missingParts(theirs)
  const different = yours.some((u) => u.matched === false)
  const panel = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    panel.current?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    panel.current?.focus({ preventScroll: true })
  }, [])

  return (
    <>
      <div className="stage compare" ref={panel} tabIndex={-1}>
        <div className="cmp-row">
          <p className="panel-label">You said</p>
          <WordMarks words={marksOf(yours)} lang={tag} showMisses compare />
        </div>
        <div className="cmp-row">
          <p className="panel-label">To say that</p>
          <WordMarks words={marksOf(theirs)} lang={tag} showMisses compare />
        </div>
        <p className="legend muted small cmp-legend">
          <span>
            <i aria-hidden="true" />
            Solid line: kept
          </span>
          <span>
            <i className="dashed" aria-hidden="true" />
            Dashed line: {different ? 'missing or different' : 'missing'}
          </span>
        </p>
      </div>
      <p className="small missing-line">
        {missing.length === 0 ? (
          'No word is missing from what you said.'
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
            .{saved && ' It goes to Today.'}
          </>
        )}
      </p>
    </>
  )
}
