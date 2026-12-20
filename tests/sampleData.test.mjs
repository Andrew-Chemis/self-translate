import { describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import {
  contentWords,
  lexiconProblems,
  proofFixtureProblems,
  sampleDataProblems,
  workedPairProblems,
} from '../scripts/lib/sample-data.mjs'
import { checkSampleData } from '../scripts/grade/checks-second.mjs'
import { SAMPLE_PHRASES, WORKED_PAIRS } from '../shared/phrases.ts'
import { PROOF_LEARNER_TURNS, SCENARIOS } from '../shared/proof.ts'
import { FALLBACK_KEY, LEX } from './fixtures/phrases.ts'
import { ITALIAN_OPENERS, OPENERS, OPENER_FITS, partnerLine } from './fixtures/proof.ts'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const lex = () => structuredClone(LEX)
const proof = (over = {}) => ({
  scenarios: SCENARIOS,
  openers: OPENERS,
  fits: OPENER_FITS,
  partnerLine,
  learnerTurns: PROOF_LEARNER_TURNS,
  others: [{ lang: 'it', openers: ITALIAN_OPENERS, partnerLine }],
  ...over,
})

describe('sample data consistency', () => {
  it('passes on the committed data', async () => {
    expect(await sampleDataProblems(ROOT)).toEqual([])
    expect((await checkSampleData(ROOT)).status).toBe('PASS')
  })

  it('has a Japanese, a Spanish and an Italian fixture for every sample phrase id, from one entry', () => {
    expect(
      lexiconProblems({ samples: SAMPLE_PHRASES, lex: LEX, fallbackKey: FALLBACK_KEY }),
    ).toEqual([])
    for (const s of SAMPLE_PHRASES) {
      expect(LEX[s.english]?.ja.natural, s.id).toBeTruthy()
      expect(LEX[s.english]?.es.natural, s.id).toBeTruthy()
      expect(LEX[s.english]?.it.natural, s.id).toBeTruthy()
    }
  })

  it('folds hungry and hunger to one word and drops stop words', () => {
    expect([...contentWords('I am hungry.')]).toEqual(['hung'])
    expect(contentWords('hunger').has('hung')).toBe(true)
  })

  const run = (mutate) => {
    const l = lex()
    mutate(l)
    return lexiconProblems({ samples: SAMPLE_PHRASES, lex: l, fallbackKey: FALLBACK_KEY })
  }

  it('finds a sample phrase with no fixture, and a fixture with no sample phrase', () => {
    expect(run((l) => delete l['Where is the bathroom?'])[0]).toMatch(
      /b-where-is-bathroom has no fixture/,
    )
    expect(run((l) => (l['Stray sentence.'] = l['Good morning.']))).toEqual(
      expect.arrayContaining([expect.stringMatching(/belongs to no sample phrase/)]),
    )
  })

  it('finds a Japanese or Spanish side taken from another phrase', () => {
    const swapped = run((l) => (l['Water, please.'].ja = l['Good morning.'].ja))
    expect(swapped.join('\n')).toMatch(/"Water, please\." ja: no gloss meaning shares a word/)
    expect(swapped.join('\n')).toMatch(/same ja text/)
    expect(run((l) => (l['Water, please.'].es = l['Good morning.'].es)).join('\n')).toMatch(
      /"Water, please\." es: no gloss meaning/,
    )
  })

  it('finds a missing language and gloss words that do not spell the text', () => {
    expect(run((l) => delete l['Good morning.'].es)).toContain('"Good morning." has no es entry')
    expect(run((l) => (l['Good morning.'].ja.natural = 'こんばんは。')).join('\n')).toMatch(
      /gloss words do not spell/,
    )
  })

  it('checks the worked pair against its sample id and its fixture', () => {
    expect(workedPairProblems({ pairs: WORKED_PAIRS, samples: SAMPLE_PHRASES, lex: LEX })).toEqual(
      [],
    )
    const wrongId = { ja: { ...WORKED_PAIRS.ja, id: 'b-good-morning' } }
    expect(workedPairProblems({ pairs: wrongId, samples: SAMPLE_PHRASES, lex: LEX })[0]).toMatch(
      /differs from b-good-morning/,
    )
    const wrongText = { es: { ...WORKED_PAIRS.es, target: [['Agua.']] } }
    expect(workedPairProblems({ pairs: wrongText, samples: SAMPLE_PHRASES, lex: LEX })[0]).toMatch(
      /differs from its fixture/,
    )
    const unknown = { ja: { ...WORKED_PAIRS.ja, id: 'b-nothing' } }
    expect(workedPairProblems({ pairs: unknown, samples: SAMPLE_PHRASES, lex: LEX })[0]).toMatch(
      /not a sample phrase/,
    )
  })
})

describe('proof fixtures', () => {
  it('has an opener that fits each scenario and no repeated partner line', () => {
    expect(proofFixtureProblems(proof())).toEqual([])
    for (const s of SCENARIOS) expect(OPENERS[s].english, s).toMatch(OPENER_FITS[s].fits)
  })

  it('fails a greeting from another setting', () => {
    const openers = {
      ...OPENERS,
      'Shopping for a small gift': OPENERS['Meeting someone for the first time'],
    }
    expect(proofFixtureProblems(proof({ openers })).join('\n')).toMatch(
      /"Nice to meet you\." (does not fit|belongs to another setting than) "Shopping/,
    )
  })

  it('fails a scenario with no opener, a stray opener and an unfitted scenario', () => {
    const { 'Asking where something is': _gone, ...rest } = OPENERS
    expect(proofFixtureProblems(proof({ openers: rest }))).toContain(
      'scenario "Asking where something is" has no opener',
    )
    expect(
      proofFixtureProblems(
        proof({ openers: { ...OPENERS, Extra: OPENERS['Ordering a drink at a cafe'] } }),
      ),
    ).toContain('opener for unknown scenario "Extra"')
    const { 'Ordering a drink at a cafe': _fit, ...fits } = OPENER_FITS
    expect(proofFixtureProblems(proof({ fits }))[0]).toMatch(/declares no opener keywords/)
  })

  it('fails when the partner repeats a line within one proof', () => {
    const repeating = (scenario, n) => partnerLine(scenario, Math.min(n, 1))
    expect(proofFixtureProblems(proof({ partnerLine: repeating })).join('\n')).toMatch(
      /says ".*" twice/,
    )
  })
})
