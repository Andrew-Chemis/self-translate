// Consistency of the sample and fixture data: a screenshot, a grader scan or a blind reviewer reads
// an English sentence beside its Japanese, Spanish and Italian, so the three must come from one entry.
// Pure functions over data; tests/sampleData.test.ts and grader check H21 feed them the repo's data.

const STOP = new Set(
  'a an the to of in on at for is are am be do does did it its this that these those and or but if so i you we my your me can could would will with by from as not no than then too'.split(
    ' ',
  ),
)
const LANGS = ['ja', 'es', 'it']

/** Content words of English text, lower-cased and cut to four letters, so hungry and hunger agree. */
export function contentWords(text) {
  return new Set(
    (text.toLowerCase().match(/[a-z]+/g) ?? [])
      .filter((w) => !STOP.has(w))
      .map((w) => w.slice(0, 4)),
  )
}

const compact = (t) => t.replace(/[\s¿?¡!。、，,.]/g, '')

/** Whether the gloss words, in order, spell the natural text (punctuation and spaces aside). */
function glossSpells(natural, gloss) {
  let at = 0
  const text = compact(natural)
  for (const g of gloss) {
    const word = compact(g.word)
    if (word === '') continue
    const found = text.indexOf(word, at)
    if (found < 0) return false
    at = found + word.length
  }
  return true
}

/**
 * Problems in the fixture lexicon against the catalogue.
 * `samples` is SAMPLE_PHRASES, `lex` maps an English sentence to `{ja, es, it}` entries of
 * `{natural, literal, gloss}`, and `fallbackKey` is the sentence whose entry stands in for typed text.
 */
export function lexiconProblems({ samples, lex, fallbackKey }) {
  const problems = []
  const englishToIds = new Map()
  for (const s of samples)
    englishToIds.set(s.english, [...(englishToIds.get(s.english) ?? []), s.id])
  for (const [english, ids] of englishToIds) {
    if (ids.length > 1)
      problems.push(`two sample ids share the English "${english}": ${ids.join(', ')}`)
    if (!lex[english])
      problems.push(
        `sample ${ids[0]} has no fixture entry, so a screenshot would show another phrase's translation`,
      )
  }
  const seen = new Map()
  for (const [english, entry] of Object.entries(lex)) {
    if (!englishToIds.has(english) && english !== fallbackKey)
      problems.push(`fixture entry "${english}" belongs to no sample phrase`)
    const words = contentWords(english)
    for (const lang of LANGS) {
      const e = entry[lang]
      if (!e?.natural) {
        problems.push(`"${english}" has no ${lang} entry`)
        continue
      }
      if (!glossSpells(e.natural, e.gloss))
        problems.push(`"${english}" ${lang}: the gloss words do not spell the natural text`)
      const used = new Set(e.gloss.flatMap((g) => [...contentWords(`${g.meaning} ${e.literal}`)]))
      if (![...words].some((w) => used.has(w)))
        problems.push(`"${english}" ${lang}: no gloss meaning shares a word with the English`)
      const key = `${lang}:${e.natural}`
      if (seen.has(key) && english !== fallbackKey && seen.get(key) !== fallbackKey)
        problems.push(`"${english}" and "${seen.get(key)}" have the same ${lang} text`)
      seen.set(key, english)
    }
  }
  return problems
}

/**
 * Problems in the static worked pair against the catalogue and the fixtures: the pair's id names a
 * sample whose English is the pair's English, and the fixture for that sentence spells the pair's text.
 */
export function workedPairProblems({ pairs, samples, lex }) {
  const problems = []
  for (const [lang, pair] of Object.entries(pairs)) {
    const sample = samples.find((s) => s.id === pair.id)
    if (!sample) problems.push(`${lang} worked pair id ${pair.id} is not a sample phrase`)
    else if (sample.english !== pair.english)
      problems.push(
        `${lang} worked pair English "${pair.english}" differs from ${pair.id}: "${sample.english}"`,
      )
    const fixture = lex[pair.english]?.[lang]?.natural
    const shown = pair.target.map(([text]) => text).join('')
    if (fixture === undefined)
      problems.push(`${lang} worked pair has no fixture for "${pair.english}"`)
    else if (fixture !== shown)
      problems.push(`${lang} worked pair "${shown}" differs from its fixture "${fixture}"`)
  }
  return problems
}

/**
 * Problems in the proof partner's mocked lines. Each scenario needs an opener that fits it, and across
 * a proof (the opener, then the reply after each learner turn) no line repeats.
 */
export function proofFixtureProblems({
  scenarios,
  openers,
  fits,
  partnerLine,
  learnerTurns,
  others = [],
}) {
  const problems = []
  const sets = [
    { lang: 'ja', openers, partnerLine, readings: true },
    ...others.map((o) => ({ readings: false, ...o })),
  ]
  for (const set of sets) {
    const tag = set.lang === 'ja' ? '' : ` (${set.lang})`
    for (const scenario of scenarios) {
      const opener = set.openers[scenario]
      const rule = fits[scenario]
      if (!opener) problems.push(`scenario "${scenario}"${tag} has no opener`)
      if (!rule) problems.push(`scenario "${scenario}" declares no opener keywords`)
      if (!opener || !rule) continue
      if (!rule.fits.test(opener.english))
        problems.push(`opener "${opener.english}"${tag} does not fit "${scenario}"`)
      if (rule.clashes.test(opener.english))
        problems.push(
          `opener "${opener.english}"${tag} belongs to another setting than "${scenario}"`,
        )
      const lines = Array.from({ length: learnerTurns + 1 }, (_, n) =>
        set.partnerLine(scenario, n, set.lang),
      )
      for (const field of ['line', 'english']) {
        const texts = lines.map((l) => l[field])
        const dup = texts.find((t, i) => texts.indexOf(t) !== i)
        if (dup !== undefined)
          problems.push(`"${scenario}"${tag}: the partner says "${dup}" twice in one proof`)
      }
      for (const l of lines)
        if (!l.line || !l.english || (set.readings && (!l.reading || !l.romaji)))
          problems.push(
            `"${scenario}"${tag}: a partner line lacks its ${set.readings ? 'reading, romaji or ' : ''}English`,
          )
    }
    for (const scenario of Object.keys(set.openers))
      if (!scenarios.includes(scenario)) problems.push(`opener for unknown scenario "${scenario}"`)
  }
  return problems
}

/** Loads the repo's data and returns every problem, for the grader and the unit test. */
export async function sampleDataProblems(root) {
  const load = (f) => import(new URL(f, `file://${root.replace(/\/?$/, '/')}`).href)
  const [{ SAMPLE_PHRASES, WORKED_PAIRS }, { SCENARIOS, PROOF_LEARNER_TURNS }, phrases, proof] =
    await Promise.all([
      load('shared/phrases.ts'),
      load('shared/proof.ts'),
      load('tests/fixtures/phrases.ts'),
      load('tests/fixtures/proof.ts'),
    ])
  return [
    ...lexiconProblems({
      samples: SAMPLE_PHRASES,
      lex: phrases.LEX,
      fallbackKey: phrases.FALLBACK_KEY,
    }),
    ...workedPairProblems({ pairs: WORKED_PAIRS, samples: SAMPLE_PHRASES, lex: phrases.LEX }),
    ...proofFixtureProblems({
      scenarios: SCENARIOS,
      openers: proof.OPENERS,
      fits: proof.OPENER_FITS,
      partnerLine: proof.partnerLine,
      learnerTurns: PROOF_LEARNER_TURNS,
      others: [{ lang: 'it', openers: proof.ITALIAN_OPENERS, partnerLine: proof.partnerLine }],
    }),
  ]
}
