import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs scripts without type declarations
import { trailingCommas } from '../scripts/check-jsonc.mjs'
// @ts-expect-error plain .mjs scripts without type declarations
import { scanText } from '../scripts/lib/repo.mjs'
import {
  checkAnonymousAccess,
  checkLicense,
  checkReadme,
  // @ts-expect-error plain .mjs scripts without type declarations
} from '../scripts/check-hackathon.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-expect-error plain .mjs scripts without type declarations
import { scanPushed } from '../scripts/check-pushed.mjs'
// @ts-expect-error plain .mjs scripts without type declarations
import { inScope, scanProse } from '../scripts/check-prose.mjs'

describe('trailingCommas', () => {
  it('finds a comma before a closing brace or bracket, across lines and comments', () => {
    expect(trailingCommas('{ "a": 1, }')).toEqual([1])
    expect(trailingCommas('{\n "a": [1, 2,\n // note\n ],\n "b": 2\n}')).toEqual([2])
  })

  it('ignores commas in strings and commas between members', () => {
    expect(trailingCommas('{ "a": "x,}", "b": [1, 2] }')).toEqual([])
    expect(trailingCommas('{ /* x, */ "a": 1 }')).toEqual([])
  })

  it('passes the committed amplify.jsonc', () => {
    const text = readFileSync(new URL('../amplify.jsonc', import.meta.url), 'utf8')
    expect(trailingCommas(text)).toEqual([])
  })
})

describe('scanText', () => {
  const rules = (text: string) => scanText(text).map((f: { rule: string }) => f.rule)

  it('flags a 12-digit number but not a 14-digit migration timestamp or a 13-digit epoch', () => {
    expect(rules(`role ${'1234'}${'56789012'} here`)).toEqual(['12-digit number (account ID?)'])
    expect(rules('20261217000008_usage_check_kind.sql')).toEqual([])
    expect(rules('Date.now() = 1766000000000')).toEqual([])
  })

  it('matches a 12-digit ID inside punctuation or text, but not inside a longer digit run', () => {
    const id = '4'.repeat(12)
    for (const text of [`arn:aws:iam::${id}:role/x`, `acct=${id}`, `x${id}y`, `${id}.dkr`]) {
      expect(rules(text)).toEqual(['12-digit number (account ID?)'])
    }
    expect(rules('4'.repeat(11))).toEqual([])
    expect(rules('4'.repeat(13))).toEqual([])
  })

  it('flags AWS access keys', () => {
    expect(rules(`key ${'AKIA'}${'B'.repeat(16)}`)).toEqual(['AWS access key id'])
  })

  it('flags private key blocks of any kind', () => {
    for (const kind of ['RSA ', 'EC ', 'OPENSSH ', '']) {
      expect(rules(`-----BEGIN ${kind}${'PRIVATE'} KEY-----`)).toEqual(['private key'])
    }
  })

  it('flags a secret access key in any assignment form, in any case', () => {
    const value = 'wJalr'.repeat(8)
    const name = ['secret', 'access', 'key']
    for (const text of [
      `${['aws', ...name].join('_')}=${value}`,
      `${['AWS', ...name].join('_').toUpperCase()}: "${value}"`,
      `${['Secret', 'Access', 'Key'].join('')}': '${value}'`,
      `"${name.join('-')}" = ${value}`,
      `${['secret', 'Access', 'Key'].join('')}: ${value}`,
    ]) {
      expect(rules(text), text).toEqual(['AWS secret key assignment'])
    }
    expect(rules(`${name.join('_')}: process.env.X`)).toEqual([])
    expect(rules(`${name.join('_')}=${'wJalr'.repeat(4)}EXAMPLEKEY`)).toEqual([])
  })

  it('flags provider token prefixes', () => {
    const body = 'a1B2c3D4e5F6'
    const cases: [string, string][] = [
      [['sk', 'ant', body].join('-'), 'Anthropic API key'],
      [['ghp', body].join('_'), 'GitHub personal access token'],
      [['github', 'pat', body].join('_'), 'GitHub fine-grained token'],
      [['gho', body].join('_'), 'GitHub OAuth token'],
      ...['a', 'b', 'p', 'r'].map((c): [string, string] => [`xox${c}-${body}`, 'Slack token']),
    ]
    for (const [token, rule] of cases) expect(rules(`token ${token}`), token).toEqual([rule])
    expect(rules('the sk-ant- prefix and ghp_ tokens')).toEqual([])
  })

  it('flags an email address unless it is a placeholder or a no-reply sender', () => {
    expect(rules(`write to person${'@'}company.io`)).toEqual(['email address'])
    expect(rules('sam@example.com noreply@anthropic.com')).toEqual([])
    expect(rules('pnpm@12.5.1 and @aws-sdk/client-polly')).toEqual([])
  })
})

describe('hackathon rules', () => {
  it('accepts the MIT license and rejects another one', () => {
    expect(checkLicense(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'))).toEqual([])
    expect(checkLicense('All rights reserved.').length).toBeGreaterThan(0)
  })

  it('wants the README pieces and warns about a missing URL until --final', () => {
    const ok = [
      'Live app: https://app.example.com',
      'Amplify Your Ideas #AWSAmplifyCompetition',
      '## Architecture',
      '## Local development',
      '## Running costs',
    ].join('\n')
    expect(checkReadme(ok)).toEqual({ problems: [], warnings: [] })
    const tbd = ok.replace('https://app.example.com', 'TBD')
    expect(checkReadme(tbd).warnings).toHaveLength(1)
    expect(checkReadme(tbd, { final: true }).problems).toHaveLength(1)
    expect(checkReadme('# Nothing').problems.length).toBeGreaterThanOrEqual(5)
  })

  it('passes the real app: anonymous POSTs to every Try it route are not 401', async () => {
    expect(await checkAnonymousAccess()).toEqual([])
  })
})

describe('scanPushed', () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()

  it('finds a secret that a later commit removed, and only in commits not on origin/main', () => {
    const dir = mkdtempSync(join(tmpdir(), 'push-'))
    try {
      git(dir, 'init', '-q', '-b', 'main')
      writeFileSync(join(dir, 'a.txt'), 'clean\n')
      git(dir, 'add', '.')
      git(dir, 'commit', '-q', '-m', 'base')
      const base = git(dir, 'rev-parse', 'HEAD')
      git(dir, 'update-ref', 'refs/remotes/origin/main', base)
      git(dir, 'checkout', '-q', '-b', 'topic')
      writeFileSync(join(dir, 'a.txt'), `token ${['ghp', 'a1B2c3D4e5F6'].join('_')}\n`)
      git(dir, 'commit', '-q', '-am', 'add')
      writeFileSync(join(dir, 'a.txt'), 'clean\n')
      git(dir, 'commit', '-q', '-am', 'remove')
      const head = git(dir, 'rev-parse', 'HEAD')
      const zero = '0'.repeat(40)
      const row = (local: string, remote: string) =>
        `refs/heads/topic ${local} refs/heads/topic ${remote}\n`

      const found = scanPushed(row(head, zero), dir)
      expect(found.map((f: { rule: string }) => f.rule)).toEqual(['GitHub personal access token'])
      expect(scanPushed(row(head, base), dir)).toHaveLength(1)
      expect(scanPushed(row(base, zero), dir)).toEqual([])
      expect(scanPushed(row(zero, head), dir)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('scanProse', () => {
  it('flags history phrasing, filler and emojis, with line numbers', () => {
    const found = scanProse('It was changed to X.\nPlain line.\nThis is simply fine \u{1F600}')
    expect(found).toEqual([
      { line: 1, kind: 'history', text: 'was changed' },
      { line: 3, kind: 'filler', text: 'simply' },
      { line: 3, kind: 'emoji', text: '\u{1F600}' },
    ])
  })

  it('skips code fences, inline code, prose-ok lines and html tags, scripts and pre blocks', () => {
    expect(
      scanProse('```\njust previously\n```\nUse `just` here.\nSimply ok <!-- prose-ok -->'),
    ).toEqual([])
    expect(scanProse('<p class="just">fine</p>\n<pre>\njust\n</pre>', { html: true })).toEqual([])
  })

  it('exempts the append-only build notes, specs and changelog, and passes the tracked docs', () => {
    expect(inScope('docs/build-notes.md')).toBe(false)
    expect(inScope('CHANGELOG.md')).toBe(false)
    expect(inScope('.kiro/specs/x/tasks.md')).toBe(false)
    expect(inScope('README.md')).toBe(true)
    expect(inScope('src/main.tsx')).toBe(false)
    for (const file of ['README.md', 'CLAUDE.md', 'index.html']) {
      const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
      expect(scanProse(text, { html: file.endsWith('.html') })).toEqual([])
    }
  })
})
