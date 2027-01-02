import { describe, expect, it } from 'vitest'
import {
  checkArticle,
  checkHtmlMeta,
  checkReadmeText,
  checkServices,
  checkVideoFiles,
  parseSrt,
  repoChecks,
  stripFences,
  wordCount,
} from '../scripts/grade/checks-repo.mjs'
import { checkTargets, makeBudget } from '../scripts/grade/checks-page.mjs'
import { groupScores, mergeById, summarize } from '../scripts/grade.mjs'
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const status = (records, id) => records.find((r) => r.id === id)?.status

describe('A3 and E3 against the raw HTML', () => {
  const html = read('index.html')
  it('pass for the committed index.html', () => {
    expect(checkHtmlMeta(html).map((r) => r.status)).toEqual(['PASS', 'PASS'])
  })
  it('fail without a noscript block, an og:image or a lang', () => {
    const noNoscript = html.replace(/<noscript>[\s\S]*<\/noscript>/, '')
    expect(status(checkHtmlMeta(noNoscript), 'A3')).toBe('FAIL')
    expect(status(checkHtmlMeta(html.replace(/property="og:image"/, 'property="x"')), 'E3')).toBe(
      'FAIL',
    )
    expect(status(checkHtmlMeta(html.replace('<html lang="en">', '<html>')), 'E3')).toBe('FAIL')
  })
  it('fail when the description is too short', () => {
    const short = html.replace(/(name="description"\s+content=")[^"]*/, '$1short')
    expect(status(checkHtmlMeta(short), 'A3')).toBe('FAIL')
  })
})

describe('README checks', () => {
  const readme = read('README.md')
  it('pass for the committed README', () => {
    for (const r of checkReadmeText(readme)) expect(r.status, r.id).toBe('PASS')
  })
  it('counts words outside code fences, and ignores table pipes', () => {
    expect(wordCount('a | b | --- | c')).toBe(3)
    expect(stripFences('x\n```bash\npnpm a b c\n```\ny')).not.toMatch(/pnpm/)
  })
  it('fails G1 over 800 words, G2 on a TODO and B5 on six commands', () => {
    const long = readme + '\n' + 'word '.repeat(200)
    expect(status(checkReadmeText(long), 'G1')).toBe('FAIL')
    expect(status(checkReadmeText(readme + '\nTBD'), 'G2')).toBe('FAIL')
    const six = readme.replace(/```bash\n[\s\S]*?```/, '```bash\na\nb\nc\nd\ne\nf\n```')
    expect(status(checkReadmeText(six), 'B5')).toBe('FAIL')
  })
  it('fails G4 without a Known limits heading', () => {
    expect(status(checkReadmeText(readme.replace('## Known limits', '## Notes')), 'G4')).toBe(
      'FAIL',
    )
  })
})

describe('service table against the imports and About', () => {
  const readme = read('README.md')
  const about = read('public/about.html')
  const sources = [
    '@aws-sdk/client-polly',
    '@anthropic-ai/bedrock-sdk',
    '@aws-amplifygen3/backend-client-js',
    'transcribestreaming.us-west-2.amazonaws.com',
  ]
  const run = (o = {}) =>
    checkServices({ readme, about, sources, root: new URL('..', import.meta.url).pathname, ...o })
  it('passes when they agree', () => {
    for (const r of run()) expect(r.status, r.id).toBe('PASS')
  })
  it('fails B2 for an import the table does not claim, and D5 for a claim with no import', () => {
    expect(status(run({ sources: [...sources, '@aws-sdk/client-s3'] }), 'B2')).toBe('FAIL')
    expect(status(run({ sources: sources.slice(0, 3) }), 'D5')).toBe('FAIL')
  })
  it('fails D4 when About drops a service', () => {
    expect(
      status(run({ about: about.replace(/<tr>\s*<td>Amazon Polly[\s\S]*?<\/tr>/, '') }), 'D4'),
    ).toBe('FAIL')
  })
})

describe('article, captions and description', () => {
  const article = read('docs/article.md')
  it('pass F1, F2, F5 and F6; the video TODO is only a warning', () => {
    const r = checkArticle(article)
    for (const id of ['F1', 'F2', 'F5', 'F6']) expect(status(r, id), id).toBe('PASS')
    expect(status(r, 'G2a')).toBe('WARN')
  })
  it('fail F2 with a second category tag and F6 without a process section', () => {
    expect(status(checkArticle(article + '\n#another-tag'), 'F2')).toBe('FAIL')
    expect(
      status(
        checkArticle(article.replace('## How I built it with a coding agent', '## Other')),
        'F6',
      ),
    ).toBe('FAIL')
  })
  it('fails G2a for a TODO that is not about the video', () => {
    expect(status(checkArticle(article + '\nTODO fix this'), 'G2a')).toBe('FAIL')
  })
  const srt = read('docs/video/captions.srt')
  const description = read('docs/video/description.txt')
  it('parses the cues and checks the opening, the last cue and the hashtag', () => {
    expect(parseSrt(srt).length).toBeGreaterThan(10)
    expect(status(checkVideoFiles({ srt, description }), 'F3')).toBe('PASS')
    expect(
      status(checkVideoFiles({ srt, description: 'Intro\n#AWSAmplifyCompetition' }), 'F3'),
    ).toBe('FAIL')
    const late = `${srt.trimEnd()}\n\n99\n00:03:00,000 --> 00:03:10,000\nLate.\n`
    expect(status(checkVideoFiles({ srt: late, description }), 'F3')).toBe('FAIL')
    const unnamed = srt.replaceAll('Amplify Your Ideas', 'a')
    expect(status(checkVideoFiles({ srt: unnamed, description }), 'F3')).toBe('FAIL')
  })
})

describe('B6 needs a real log', () => {
  it('is FAIL until docs/agent-evidence/aws-amplify-skill.txt names the skill, then PASS', () => {
    expect(status(repoChecks(new URL('..', import.meta.url).pathname), 'B6')).toBe(
      readFileSyncExists() ? 'PASS' : 'FAIL',
    )
  })
})
function readFileSyncExists() {
  try {
    return /aws-amplify/i.test(read('docs/agent-evidence/aws-amplify-skill.txt'))
  } catch {
    return false
  }
}

describe('scoring and reports', () => {
  const r = (id, st) => ({
    id,
    group: id[0],
    sourced: false,
    status: st,
    value: '',
    threshold: '',
    evidence: '',
  })
  it('merges by id with the worst status and scores groups', () => {
    const merged = mergeById([r('A3', 'PASS'), r('A3', 'FAIL'), r('A1', 'SKIP'), r('B1', 'WARN')])
    expect(status(merged, 'A3')).toBe('FAIL')
    expect(groupScores(merged)).toEqual({
      A: { score: 0, scored: 1, skipped: 1 },
      B: { score: 0.5, scored: 1, skipped: 0 },
    })
  })
  it('lists failures before passes in the summary and leaves manual checks unscored', () => {
    const text = summarize(
      [r('A3', 'FAIL'), r('B1', 'PASS')],
      [{ ...r('G3', 'MANUAL'), evidence: 'judge it' }],
      { mode: 'local', seconds: 1 },
    )
    expect(text.indexOf('## Failing')).toBeLessThan(text.indexOf('## Passing'))
    expect(text).toMatch(/Manual checks \(unscored\)[\s\S]*G3/)
  })
})

describe('live spend budget and targets', () => {
  it('allows 2 examples, 1 translate and 1 check, and refuses more', () => {
    const b = makeBudget()
    b.spend('example')
    b.spend('example')
    expect(() => b.spend('example')).toThrow(/budget/)
    b.spend('translate')
    expect(() => b.spend('translate')).toThrow()
    b.spend('check')
    expect(() => b.spend('check')).toThrow()
  })
  it('allows a third example only for the voice path', () => {
    const b = makeBudget({ voice: true })
    for (let i = 0; i < 3; i++) b.spend('example')
    expect(() => b.spend('example')).toThrow()
  })
  it('C5 fails on a 404 and on a 500', async () => {
    const codes = { '/about.html': 404, '/api/costs': 500 }
    const get = async (u) => codes[new URL(u).pathname] ?? 200
    const rec = await checkTargets('https://x.test', get)
    expect(rec.status).toBe('FAIL')
    expect(rec.evidence).toMatch(/\/about.html 404.*\/api\/costs 500/)
  })
})
