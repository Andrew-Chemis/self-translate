import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Tracked files plus new files not yet ignored, so a secret is caught before it is added. */
export function repoFiles() {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: ROOT,
      encoding: 'utf8',
    },
  )
  return out.split('\0').filter(Boolean)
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

const ACCOUNT_ID = /(?<![\w.-])\d{12}(?![\w.-])/g
const AWS_KEY = /\b(?:AKIA|ASIA|AGPA|AIDA|AROA)[0-9A-Z]{16}\b/g
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g
const SECRET_ASSIGN = /aws_secret_access_key\s*[:=]\s*['"]?[A-Za-z0-9/+=]{30,}/gi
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
    hit('AWS secret key assignment', SECRET_ASSIGN)
    hit('email address', EMAIL, (m) => !EMAIL_ALLOW.some((re) => re.test(m)))
  })
  return findings
}
