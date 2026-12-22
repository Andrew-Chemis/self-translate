#!/usr/bin/env node
// The server-log gate: reads the compute (runtime) logs since the deploy started and fails on a
// [speak] or [speak-marks] line, an unhandled error or a 5xx line. It prints how many WARN lines it saw.
//   node scripts/scan-logs.mjs --app <name> --env <env> --since <ISO time> [--file <log file, or - for stdin>]
// The command is LOGS_COMMAND, with {app}, {env} and {since} filled in, split on spaces and run without
// a shell. Default: aws amplifygen3 logs get --app {app} --env {env} --log-type runtime --start-time {since}
// The flags are from `aws amplifygen3 logs get help` (aws 2.44.1). The line format of the runtime log is
// not documented there, so the patterns below are broad and unverified (docs/build-notes.md).
// Exit codes: 0 clean, 1 a failing line, 2 the logs could not be read.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

export const DEFAULT_LOGS_COMMAND =
  'aws amplifygen3 logs get --app {app} --env {env} --log-type runtime --start-time {since}'

const RULES = [
  ['speak', /\[speak(?:-marks)?\]/],
  ['unhandled', /\[unhandled\]|unhandled\s?(?:rejection|error|exception)|uncaughtException/i],
  [
    '5xx',
    /"status(?:Code)?"\s*:\s*5\d\d\b|\bstatus(?:Code)?[=: ]\s*5\d\d\b|\b(?:GET|POST|PUT|PATCH|DELETE|HEAD)\s+\S+\s+(?:HTTP\/\d(?:\.\d)?\s+)?5\d\d\b|\bHTTP\/\d(?:\.\d)?"?\s+5\d\d\b/i,
  ],
]
const WARN = /\bWARN(?:ING)?\b|"level"\s*:\s*"warn(?:ing)?"|"event"\s*:\s*"cap_hit"/

// oxlint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g

/** Classifies log text: `{ lines, failures: [{ rule, line }], warns }`. A line counts once, failing before WARN. */
export function scanLogs(text) {
  const lines = text
    .replace(ANSI, '')
    .split('\n')
    .filter((l) => l.trim() !== '')
  const failures = []
  let warns = 0
  for (const line of lines) {
    const hit = RULES.find(([, re]) => re.test(line))
    if (hit) failures.push({ rule: hit[0], line })
    else if (WARN.test(line)) warns++
  }
  return { lines: lines.length, failures, warns }
}

/** The program and arguments for a command template. */
export function buildCommand(template, vars) {
  const filled = template.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m)
  const [cmd, ...args] = filled.trim().split(/\s+/)
  return { cmd, args }
}

export function report(result, since) {
  const out = [
    `Scanned ${result.lines} log lines since ${since}: ${result.failures.length} failing, WARN count ${result.warns}.`,
  ]
  const byRule = {}
  for (const f of result.failures) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1
  if (result.failures.length)
    out.push(
      `Failing by rule: ${JSON.stringify(byRule)}`,
      ...result.failures.slice(0, 20).map((f) => `  [${f.rule}] ${f.line.slice(0, 240)}`),
    )
  return out.join('\n')
}

function main() {
  const { values } = parseArgs({
    options: {
      app: { type: 'string', default: 'self-translate' },
      env: { type: 'string', default: 'production' },
      since: { type: 'string' },
      file: { type: 'string' },
    },
  })
  if (!values.since) {
    console.error(
      'Usage: node scripts/scan-logs.mjs --app <name> --env <env> --since <ISO time> [--file <path|->]',
    )
    process.exit(2)
  }
  let text
  try {
    if (values.file) text = readFileSync(values.file === '-' ? 0 : values.file, 'utf8')
    else {
      const { cmd, args } = buildCommand(process.env.LOGS_COMMAND || DEFAULT_LOGS_COMMAND, values)
      text = execFileSync(cmd, args, {
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    }
  } catch (err) {
    const detail = String(err.stderr || err.message)
      .trim()
      .split('\n')
      .slice(0, 3)
      .join(' ')
    console.error(
      `Could not read the logs: ${detail}\nSet LOGS_COMMAND to a command that prints the runtime logs; see scripts/scan-logs.mjs.`,
    )
    process.exit(2)
  }
  const result = scanLogs(text)
  const out = report(result, values.since)
  if (result.failures.length) {
    console.error(out)
    process.exit(1)
  }
  console.log(out)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
