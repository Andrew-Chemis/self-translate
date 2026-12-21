import { LANGUAGES, type LangCode } from '../../shared/languages.ts'
import { DIFFICULTIES, DIFFICULTY_LABELS, findPhrase } from '../../shared/phrases.ts'
import { buildStatus } from '../lib/buildup.ts'
import { DEMOS, DEMO_ENGLISH, LANDING_SAMPLES } from '../lib/demo.ts'
import { usePrefs } from '../lib/prefs.tsx'
import { usePreviews } from '../lib/usePreviews.ts'
import type { DemoPlayer } from '../lib/useDemo.ts'
import { ExampleRow } from './ExampleRow.tsx'
import { StatusLine } from './StatusLine.tsx'

/** The sentence field the closing button returns to; PracticePanel gives it this id. */
export const SENTENCE_FIELD_ID = 'own-sentence'

export function LandingIntro({ lang }: { lang: LangCode }) {
  const name = LANGUAGES[lang].label
  return (
    <div className="pitch">
      <h1>Learn to say your own sentences in {name}.</h1>
      <p>
        Say something in English. Hear it in {name}, then build it up from the last words until you
        can say it yourself.
      </p>
    </div>
  )
}

/** One real sentence as a staircase: each step adds the piece before the ones already learned. */
export function BuildDemo({ lang, demo }: { lang: LangCode; demo: DemoPlayer }) {
  const { pieces, space, ems } = DEMOS[lang]
  const { build } = demo
  const tag = LANGUAGES[lang].bcp47
  return (
    <div className="demo">
      <p className="demo-english">
        <strong>“{DEMO_ENGLISH}”</strong>
        <br />
        Start with the end. Add one piece at a time.
      </p>
      <ol className="stair" style={{ '--ems': ems } as React.CSSProperties}>
        {pieces
          .map((p, from) => (
            <li key={p.text} className={build && build.from !== from ? 'rest' : undefined}>
              {from > 0 && <small>{p.meaning}</small>}
              <span lang={tag}>
                <b>{p.text}</b>
                {pieces
                  .slice(from + 1)
                  .map((q) => space + q.text)
                  .join('')}
              </span>
            </li>
          ))
          .toReversed()}
      </ol>
      <div className="demo-play">
        <button type="button" disabled={demo.muted} onClick={build ? demo.stop : demo.start}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path d={build ? 'M2 2h12v12H2z' : 'M2 0l13 8-13 8z'} />
          </svg>
          {build ? 'Stop' : 'Hear it build up'}
        </button>
        <StatusLine>
          {demo.error ||
            buildStatus(build, false) ||
            'Each step plays, then waits for you to repeat it.'}
        </StatusLine>
      </div>
    </div>
  )
}

/** The piece the example says was missed. */
const MISSED = 2

function Words({ lang, demo }: { lang: LangCode; demo: DemoPlayer }) {
  const { label, bcp47 } = LANGUAGES[lang]
  return (
    <section className="band">
      <h2>Tap any word to hear only that word.</h2>
      <p className="lead">
        Each one comes with what it means, in the order {label} puts them. Play the whole sentence
        at normal speed or slowly.
      </p>
      <div className="pieces">
        {DEMOS[lang].pieces.map((p, i) => (
          <button
            type="button"
            key={p.text}
            disabled={demo.muted}
            className={demo.sounding === i ? 'sounding' : undefined}
            onClick={() => void demo.playPiece(i)}
          >
            <b lang={bcp47}>{p.text}</b>
            {p.romaji && <span>{p.romaji}</span>}
            <span>{p.meaning}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function SayItBack({ lang }: { lang: LangCode }) {
  return (
    <section className="band split">
      <div>
        <h2>Say it back and see which words came through.</h2>
        <p className="lead">
          It shows the words a speech engine heard and checks that your meaning is right. It never
          grades your accent. Words you miss come back for review on Today.
        </p>
      </div>
      <div>
        <p className="lead">For example, this is one try with a word missed:</p>
        <ul className="one-try">
          {DEMOS[lang].pieces.map((p, i) => (
            <li key={p.text} className={i === MISSED ? 'missed' : undefined}>
              <span lang={LANGUAGES[lang].bcp47}>{p.text}</span>
              <small>{i === MISSED ? 'not heard' : 'heard'}</small>
            </li>
          ))}
        </ul>
        <p className="lead">Next, you practice the one it missed.</p>
      </div>
    </section>
  )
}

const SAMPLES = LANDING_SAMPLES.flatMap((id) => findPhrase(id) ?? [])

const ANSWERS = [
  [
    'Is it free?',
    'Yes. There is no paid plan and no card field. A free account saves your sentences and gives you 30 new ones a day.',
  ],
  [
    'Do I need a microphone?',
    'No. You can type your sentence, and type your answer when you say it back.',
  ],
  [
    'Are the translations right?',
    'Usually. They are machine translations that no person has checked, so ask a native speaker when it matters.',
  ],
  [
    'What happens to my recording?',
    'Amazon Transcribe turns it into text. This app never stores your voice.',
  ],
] as const

/** Everything under the first screen: how it works, samples to open, and short answers. */
export function LandingBelow({
  lang,
  demo,
  onSample,
}: {
  lang: LangCode
  demo: DemoPlayer
  onSample: (id: string) => void
}) {
  const { label, bcp47 } = LANGUAGES[lang]
  const previews = usePreviews(LANDING_SAMPLES, lang, usePrefs().script)
  return (
    <>
      <Words lang={lang} demo={demo} />
      <SayItBack lang={lang} />
      <section className="band">
        <h2>Nothing in mind? Take one of these.</h2>
        <div className="levels3">
          {DIFFICULTIES.map((level) => (
            <div key={level}>
              <h3>{DIFFICULTY_LABELS[level]}</h3>
              <ul>
                {SAMPLES.filter((p) => p.level === level).map((p) => (
                  <li key={p.id}>
                    <ExampleRow
                      english={p.english}
                      target={previews[p.id]?.text ?? ''}
                      targetLang={previews[p.id]?.lang ?? bcp47}
                      onOpen={() => onSample(p.id)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <section className="band">
        <h2>Before you start</h2>
        <dl className="qa">
          {ANSWERS.map(([question, answer]) => (
            <div key={question}>
              <dt>{question}</dt>
              <dd>{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="band closing">
        <h2>What did you say today?</h2>
        <button
          type="button"
          onClick={() => {
            window.scrollTo?.(0, 0)
            document.getElementById(SENTENCE_FIELD_ID)?.focus({ preventScroll: true })
          }}
        >
          Say it in {label}
        </button>
      </section>
    </>
  )
}
