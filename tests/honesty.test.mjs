import { describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { honestyFindings, honestyTargets, scanHonesty } from '../scripts/lib/honesty.mjs'
import { checkHonesty } from '../scripts/grade/checks-second.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const rules = (text, opts) => scanHonesty(text, opts).map((f) => f.rule)

describe('honesty wording lint', () => {
  it.each([
    ['Your pronunciation score is 80.', 'pronunciation-score'],
    ['We score your pronunciation as you speak.', 'score-pronunciation'],
    ['Accent score: high', 'accent-score'],
    ['Drill the weakest sound', 'weakest-sound'],
    ['Water still fails: missed 2 times.', 'still-fails'],
    ['<dt>Words recognised</dt>\n<dd>{percent}%</dd>', 'percent-heard'],
    ['Words recognised: 85%', 'percent-heard'],
    ['85% heard', 'percent-heard'],
    ['Heard 85 % of the words', 'percent-heard'],
  ])('flags %j', (text, rule) => {
    expect(rules(text)).toContain(rule)
  })

  it.each([
    'You used 5 of 8 of your words.',
    '62% of your words were used.',
    'Up from 50% on Dec 12.',
    'Heard 7 of 8 words. Not heard: と',
    'Words heard 7 of 8',
    'The check hears words, so 7 of 8 are heard.',
    'This is not a pronunciation score.',
    'There is no accent score and never a grade.',
    'Every word was heard.\n<p>Done 100%</p>',
  ])('allows %j', (text) => {
    expect(scanHonesty(text)).toEqual([])
  })

  it('still flags a claim in a later sentence than a negation', () => {
    expect(rules('This is not magic. It gives a pronunciation score.')).toEqual([
      'pronunciation-score',
    ])
  })

  it('honours the honesty-ok marker on the same line', () => {
    expect(scanHonesty('Pronunciation score <!-- honesty-ok -->')).toEqual([])
    expect(scanHonesty('const a = "weakest sound" // honesty-ok', { code: true })).toEqual([])
  })

  it('skips comment lines in code but not in prose', () => {
    expect(scanHonesty('// the weakest sound is found here', { code: true })).toEqual([])
    expect(scanHonesty(' * Words recognised 80%', { code: true })).toEqual([])
    expect(rules('// the weakest sound', { code: false })).toEqual(['weakest-sound'])
  })

  it('reports the line number of the match', () => {
    expect(scanHonesty('fine\nfine\nAccent score').map((f) => f.line)).toEqual([3])
  })

  it('covers the files a visitor or scorer reads, and finds none today', () => {
    const targets = honestyTargets(ROOT)
    for (const f of [
      'README.md',
      'public/llms.txt',
      '.kiro/specs/self-translate-blind-prfaq/press-release.md',
      'public/about.html',
      'src/components/SayIt.tsx',
      'src/lib/companion.ts',
      'shared/grade.ts',
    ])
      expect(targets, f).toContain(f)
    expect(honestyFindings(ROOT)).toEqual([])
  })

  it('finds a claim in a scanned file of another root, and the grader record fails', () => {
    const root = mkdtempSync(join(tmpdir(), 'honesty-'))
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'README.md'), 'Fine.\n')
    writeFileSync(join(root, 'src', 'A.tsx'), '<p>Your pronunciation score</p>\n')
    expect(honestyFindings(root)).toMatchObject([{ file: 'src/A.tsx', line: 1 }])
    expect(checkHonesty(root).status).toBe('FAIL')
    expect(checkHonesty(ROOT).status).toBe('PASS')
  })
})
