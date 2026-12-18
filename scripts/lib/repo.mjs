import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Runs git and returns its stdout; a failure throws with git's stderr on the error. */
export function git(args, cwd = ROOT) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

/** Tracked files plus new files not yet ignored, so a secret is caught before it is added. */
export function repoFiles() {
  return git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter(Boolean)
}

const BINARY = /\.(png|jpe?g|gif|webp|ico|mp3|woff2?|pdf|zip|gz)$/i

export function readText(file) {
  if (BINARY.test(file)) return null
  try {
    const text = readFileSync(`${ROOT}${file}`, 'utf8')
    return text.includes('\0') ? null : text
  } catch {
    return null
  }
}

/** Lockfile hashes and generated files are not scanned. */
export const SKIP_SCAN = /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/

const ACCOUNT_ID = /(?<!\d)\d{12}(?!\d)/g
const AWS_KEY = /\b(?:AKIA|ASIA|AGPA|AIDA|AROA)[0-9A-Z]{16}\b/g
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g
/** A value containing EXAMPLE is AWS's own documentation placeholder, not a credential. */
const SECRET_ASSIGN = /secret[_-]?access[_-]?key['"]?\s*[:=]\s*['"]?[A-Za-z0-9/+=]{20,}/gi
const TOKEN_PREFIXES = [
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{8,}/g],
  ['GitHub personal access token', /\bghp_[A-Za-z0-9]{8,}/g],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{8,}/g],
  ['GitHub OAuth token', /\bgho_[A-Za-z0-9]{8,}/g],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{8,}/g],
]
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g

/** Addresses that are fine to commit: placeholders and no-reply senders. */
const EMAIL_ALLOW = [
  /^noreply@/i,
  /^no-reply@/i,
  /@example\.(com|org|net)$/i,
  /@.+\.test$/i,
  /@users\.noreply\.github\.com$/i,
]

/** Every finding in one text as `{rule, match, line}`. */
export function scanText(text, { accountIds = true } = {}) {
  const findings = []
  const lines = text.split('\n')
  lines.forEach((line, i) => {
    const hit = (rule, re, ok = () => true) => {
      for (const m of line.matchAll(re))
        if (ok(m[0])) findings.push({ rule, match: m[0], line: i + 1 })
    }
    if (accountIds) hit('12-digit number (account ID?)', ACCOUNT_ID)
    hit('AWS access key id', AWS_KEY)
    hit('private key', PRIVATE_KEY)
    hit('AWS secret key assignment', SECRET_ASSIGN, (m) => !/EXAMPLE/.test(m))
    for (const [rule, re] of TOKEN_PREFIXES) hit(rule, re)
    hit('email address', EMAIL, (m) => !EMAIL_ALLOW.some((re) => re.test(m)))
  })
  return findings
}
