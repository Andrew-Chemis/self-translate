#!/usr/bin/env node
// Fails on history narration, filler and emojis in tracked .md and .html files. Patterns are shared
// with the prose-check hook in .claude/hooks/prose-patterns.json. Skips code fences, inline code,
// script/style/pre blocks, CHANGELOG.md, docs/build-notes.md (append-only) and .kiro/specs (their
// register belongs to the spec owner). A line carrying
// <!-- prose-ok --> is skipped.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROOT, readText, repoFiles } from './lib/repo.mjs'

const raw = JSON.parse(readFileSync(`${ROOT}.claude/hooks/prose-patterns.json`, 'utf8'))
const compile = (list) => list.map((p) => new RegExp(p, 'i'))
export const PATTERNS = {
  history: compile(raw.history),
  filler: compile(raw.filler),
  emoji: raw.emojiRanges,
}

// Generated result tables quote sample phrases and model output verbatim, so filler words in them are data.
const EXEMPT = new Set([
  'docs/build-notes.md',
  'docs/sample-quality.md',
  'docs/latency.md',
  'evals/translation/results.md',
])
const EXEMPT_DIR = '.kiro/specs/'

export function inScope(file) {
  return (
    /\.(?:md|html)$/i.test(file) &&
    basename(file) !== 'CHANGELOG.md' &&
    !EXEMPT.has(file) &&
    !file.startsWith(EXEMPT_DIR)
  )
}

/** Findings in one text as `{line, kind, text}`. */
export function scanProse(text, { html = false, patterns = PATTERNS } = {}) {
  const out = []
  let fence = false
  let block = false
  text.split('\n').forEach((line, i) => {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fence = !fence
      return
    }
    if (html) {
      if (/<(?:script|style|pre)\b/i.test(line)) block = true
      const closed = /<\/(?:script|style|pre)>/i.test(line)
      if (block) {
        if (closed) block = false
        return
      }
    }
    if (fence || line.includes('<!-- prose-ok -->')) return
    let prose = line.replace(/`[^`]*`/g, '')
    if (html) prose = prose.replace(/<[^>]*>/g, '')
    for (const kind of ['history', 'filler']) {
      for (const re of patterns[kind]) {
        const m = re.exec(prose)
        if (m) out.push({ line: i + 1, kind, text: m[0] })
      }
    }
    for (const ch of prose) {
      const cp = ch.codePointAt(0)
      if (patterns.emoji.some(([lo, hi]) => cp >= lo && cp <= hi)) {
        out.push({ line: i + 1, kind: 'emoji', text: ch })
        break
      }
    }
  })
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let count = 0
  for (const file of repoFiles().filter(inScope)) {
    const text = readText(file)
    if (text === null) continue
    for (const f of scanProse(text, { html: /\.html$/i.test(file) })) {
      console.error(`${file}:${f.line} ${f.kind} "${f.text}"`)
      count++
    }
  }
  if (count > 0) {
    console.error(
      `${count} prose finding(s). State the current fact; mark a deliberate use with <!-- prose-ok -->.`,
    )
    process.exit(1)
  }
  console.log('No history narration, filler or emojis in tracked .md and .html files.')
}
