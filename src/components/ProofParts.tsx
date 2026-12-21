import { LANGUAGES, MAX_ENGLISH_CHARS, type LangCode } from '../../shared/languages.ts'
import { formatDay } from '../../shared/dates.ts'
import type { Part } from '../../shared/parts.ts'
import {
  countedProofs,
  isTypedProof,
  repeatedReplies,
  wordsUsed,
  type ProofLine,
  type ProofTurnResult,
  type ScoredTurn,
} from '../../shared/proof.ts'
import type { BankToken } from '../../shared/wordBank.ts'
import type { DeckPhrase, ProofRecord } from '../lib/learnTypes.ts'
import { buildSentence, type Script } from '../../shared/script.ts'
import { CheckNote } from './CheckNote.tsx'
import { Notice } from './Notice.tsx'
import { StatusLine } from './StatusLine.tsx'
import { WordBank } from './WordBank.tsx'

/** A partner line in the chosen script, with the English one tap away. */
export function PartnerLine({
  line,
  lang,
  script,
  showEnglish,
  onToggleEnglish,
  onHear,
  hidden = false,
}: {
  line: ProofTurnResult | null
  lang: LangCode
  script: Script
  showEnglish: boolean
  onToggleEnglish: () => void
  onHear: () => void
  /** Keeps the box and hides it, for a proof that cannot start. */
  hidden?: boolean
}) {
  const l = LANGUAGES[lang]
  const shown = partnerText(line, l.hasReadings ? script : 'kanji')
  return (
    <div className="partner-line" style={{ visibility: hidden ? 'hidden' : 'visible' }}>
      <p className="lbl">Partner</p>
      <p className="target" lang={script === 'romaji' && l.hasReadings ? 'ja-Latn' : l.bcp47}>
        {shown.main}
      </p>
      <p className="muted small" lang="ja">
        {shown.gloss}
      </p>
      <p
        className="muted small"
        lang="en"
        style={{ visibility: showEnglish ? 'visible' : 'hidden' }}
      >
        {line?.english ?? ''}
      </p>
      <div className="row">
        <button
          className="btn small"
          aria-pressed={showEnglish}
          disabled={!line}
          onClick={onToggleEnglish}
        >
          {showEnglish ? 'Hide English' : 'Show English'}
        </button>
        <button className="btn small" disabled={!line?.audio_mp3} onClick={onHear}>
          Hear it again
        </button>
      </div>
    </div>
  )
}

/** The line in the chosen script; with kanji the reading sits under it as a light gloss. */
function partnerText(
  line: ProofTurnResult | null,
  script: Script,
): { main: string; gloss: string } {
  if (!line) return { main: '', gloss: '' }
  if (script === 'kana') return { main: line.reading || line.line, gloss: '' }
  if (script === 'romaji') return { main: line.romaji || line.reading || line.line, gloss: '' }
  return { main: line.line, gloss: line.reading }
}

/** The learner's own phrases; a tap puts one in the reply field. */
export function PhrasesStrip({
  phrases,
  lang,
  script,
  disabled,
  onPick,
}: {
  phrases: readonly DeckPhrase[]
  lang: LangCode
  script: Script
  disabled: boolean
  onPick: (text: string) => void
}) {
  const l = LANGUAGES[lang]
  const form = l.hasReadings ? script : 'kanji'
  return (
    <div className="phrases-strip">
      <h3>Your phrases</h3>
      <ul>
        {phrases.map((p) => (
          <li key={p.key}>
            <button
              className="chip"
              lang={form === 'romaji' ? 'ja-Latn' : l.bcp47}
              disabled={disabled}
              onClick={() => onPick(p.translation.natural)}
            >
              <span>{buildSentence(p.translation.natural, p.translation.gloss, form)}</span>
              <span className="muted small" lang="en">
                {p.english}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const surfaceOf = (words: readonly Part[], ids: readonly string[]) =>
  ids.map((id) => words.find((w) => w.id === id)?.surface ?? '').filter(Boolean)

/** The conversation so far; each reply says which of the learner's words it used. */
export function ProofLog({
  lines,
  scored,
  words,
  lang,
}: {
  lines: readonly ProofLine[]
  scored: readonly ScoredTurn[]
  words: readonly Part[]
  lang: LangCode
}) {
  const l = LANGUAGES[lang]
  const repeated = repeatedReplies(scored)
  return (
    <ol className="proof-lines">
      {lines.map((line, i) => {
        const learner = line.who === 'learner'
        const replyIndex = lines.slice(0, i).filter((x) => x.who === 'learner').length
        const turn = learner ? scored[replyIndex] : undefined
        return (
          <li key={i} className={learner ? 'learner' : 'partner'}>
            <span className="lbl">{learner ? 'You' : 'Partner'}</span>
            <span lang={l.bcp47}>{line.text}</span>
            {turn && <Judged turn={turn} words={words} repeated={repeated[replyIndex] === true} />}
          </li>
        )
      })}
    </ol>
  )
}

function Judged({
  turn,
  words,
  repeated,
}: {
  turn: ScoredTurn
  words: readonly Part[]
  repeated: boolean
}) {
  if (turn.source === 'assembled')
    return (
      <span className="judged muted small">Tapped from your phrases. Not counted as used.</span>
    )
  if (repeated)
    return <span className="judged muted small">Same as an earlier reply. Not counted again.</span>
  const used = surfaceOf(words, turn.used ?? [])
  const missed = surfaceOf(words, turn.missed)
  if (used.length === 0 && missed.length === 0) return null
  return (
    <span className="judged muted small">
      Used: {used.join(' ') || 'none'}. Not used yet: {missed.join(' ') || 'none'}.
    </span>
  )
}

/** The headline, the comparison with the proof before and the retest date. */
export function ProofResult({
  proof,
  previous,
  practice,
  saveState,
  lines,
  scored,
  words,
  lang,
}: {
  proof: ProofRecord
  /** The proof this one is compared with; null for a first proof. */
  previous: ProofRecord | null
  /** An earlier proof this week already counts. */
  practice: boolean
  saveState: 'saving' | 'saved' | 'failed'
  lines: readonly ProofLine[]
  scored: readonly ScoredTurn[]
  words: readonly Part[]
  lang: LangCode
}) {
  const counts = wordsUsed(proof.turns)
  const typedProof = isTypedProof(proof.turns)
  return (
    <div className="heard">
      <p className="proof-score">
        {typedProof ? 'Typed proof. ' : ''}
        {counts ? `Used ${usedWords(counts)}.` : 'Proof finished.'}
      </p>
      <p className="muted small">
        The proof counts how many of your own words you used, not whether each reply fits the
        question.
      </p>
      {typedProof && (
        <p className="muted small">
          Some replies were typed or tapped together, so this is not a spoken proof.
        </p>
      )}
      <p>{compareLine(proof, previous, practice)}</p>
      <p>
        {saveState === 'saved' &&
          `Saved. These phrases are set to retest on ${formatDay(proof.retest_at)}, a week from now.`}
        {saveState === 'saving' && 'Saving your proof.'}
        {saveState === 'failed' && 'Not saved. Your result is shown below.'}
      </p>
      <ProofLog lines={lines} scored={scored} words={words} lang={lang} />
      <CheckNote source={typedProof ? 'typed' : 'voice'} />
    </div>
  )
}

/** "1 of your 2 words". */
export const usedWords = ({ used, total }: { used: number; total: number }): string =>
  `${used} of your ${total} ${total === 1 ? 'word' : 'words'}`

function compareLine(proof: ProofRecord, previous: ProofRecord | null, practice: boolean): string {
  if (!previous) return 'First proof: this is your baseline.'
  const when = formatDay(previous.created_at)
  const counts = wordsUsed(previous.turns)
  // A proof saved without its words has only a share, which is not shown.
  const before = counts ? usedWords(counts) : null
  if (practice) {
    const was = before ? `: ${before} used` : ''
    return `This try is practice. This week's proof was on ${when}${was}.`
  }
  if (!before) return `Your last proof was on ${when}.`
  let change = 'Same as'
  if (proof.score > previous.score) change = 'Up from'
  else if (proof.score < previous.score) change = 'Down from'
  return `${change} ${before} on ${when}.`
}

/** The proof the next one is compared with, and whether this week's already counts. */
export function comparison(
  recent: readonly ProofRecord[],
  thisWeek: string,
): { previous: ProofRecord | null; practice: boolean } {
  const counted = countedProofs(recent)
  const mine = counted.find((p) => p.week_start === thisWeek)
  if (mine) return { previous: mine, practice: true }
  return { previous: counted[0] ?? null, practice: false }
}

export interface ProofControlsProps {
  ready: boolean
  busy: boolean
  recording: boolean
  waiting: boolean
  canReply: boolean
  typing: boolean
  typed: string
  status: string
  partial: string
  lang: string
  label: string
  script: Script
  hasReadings: boolean
  bank: readonly BankToken[]
  glue: string
  /** There is no microphone to use, or it was refused. */
  noMic: boolean
  /** Changes after each reply, so the word bank starts empty again. */
  bankKey: number
  error: { message: string; cap: boolean } | null
  anonymous: boolean
  onRetry: (() => void) | undefined
  onSignUp: () => void
  onStart: () => void
  onReply: () => void
  onToggleTyping: () => void
  onType: (text: string) => void
  /** The text changed by tapping tiles or phrases, not by typing. */
  onBuild: (text: string) => void
  onSend: () => void
}

/** An anonymous visitor whose free proofs are used up. */
export const isCapped = (error: { cap: boolean } | null, anonymous: boolean): boolean =>
  error?.cap === true && anonymous

const CAPPED_TEXT =
  'Free proofs are used up for today. Sign up to take the proof with your saved phrases.'

/** The action row, the error right under it, the status line and the typed reply with its word bank. */
export function ProofControls(props: ProofControlsProps) {
  const { ready, busy, recording, waiting, typing, typed, error, noMic } = props
  let replyClass = noMic ? 'btn' : 'btn tone tone-record'
  if (recording) replyClass = 'btn tone tone-record live'
  const capped = isCapped(error, props.anonymous)
  return (
    <>
      <div className="row proof-actions">
        {ready ? (
          <button className="btn primary" disabled={busy} onClick={props.onStart}>
            Take the proof
          </button>
        ) : (
          <>
            {!typing && (
              <button
                className={replyClass}
                disabled={waiting || !props.canReply}
                onClick={props.onReply}
              >
                {recording ? 'Stop' : 'Say your reply'}
              </button>
            )}
            <button
              className={noMic && !typing ? 'btn small primary' : 'btn small'}
              aria-pressed={typing}
              disabled={waiting || recording}
              onClick={props.onToggleTyping}
            >
              {typing ? 'Say it aloud' : 'Type it instead'}
            </button>
          </>
        )}
      </div>
      {noMic && !ready && (
        <p className="muted small proof-mic">No microphone to use here, so type your replies.</p>
      )}
      {error && (
        <Notice kind="error" onRetry={props.onRetry}>
          {capped ? CAPPED_TEXT : error.message}
        </Notice>
      )}
      {capped && (
        <button className="btn primary" onClick={props.onSignUp}>
          Sign up
        </button>
      )}
      <StatusLine>{props.status}</StatusLine>
      <p className="muted small proof-heard" lang={props.lang}>
        {recording ? props.partial : ''}
      </p>
      {typing && !ready && (
        <>
          <div className="slot-row">
            <div className="slot">
              <textarea
                aria-label={`Type your reply in ${props.label}`}
                lang={props.lang}
                value={typed}
                maxLength={MAX_ENGLISH_CHARS}
                placeholder={`Type it in ${props.label}`}
                onChange={(e) => props.onType(e.target.value)}
              />
            </div>
            <button
              className="btn primary"
              disabled={waiting || !props.canReply || !typed.trim()}
              onClick={props.onSend}
            >
              Send
            </button>
          </div>
          <WordBank
            key={props.bankKey}
            tokens={props.bank}
            script={props.script}
            hasReadings={props.hasReadings}
            lang={props.lang}
            glue={props.glue}
            label="Build your reply from pieces"
            disabled={waiting || !props.canReply}
            onChange={props.onBuild}
          />
        </>
      )}
    </>
  )
}
