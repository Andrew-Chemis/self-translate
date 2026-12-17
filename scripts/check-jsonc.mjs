#!/usr/bin/env node
// amplify.jsonc must have no trailing commas: the Amplify CLI's parser rejects them.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'

/** Positions of a comma that is followed, ignoring space and comments, by `}` or `]`. */
export function trailingCommas(text) {
  const found = []
  let i = 0
  let line = 1
  let pendingComma = null
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '\n') line++
    if (c === '"') {
      i++
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
      pendingComma = null
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
      continue
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      for (const ch of text.slice(i, end < 0 ? text.length : end)) if (ch === '\n') line++
      i = end < 0 ? text.length : end + 2
      continue
    } else if (c === ',') {
      pendingComma = line
    } else if (c === '}' || c === ']') {
      if (pendingComma !== null) found.push(pendingComma)
      pendingComma = null
    } else if (!/\s/.test(c)) {
      pendingComma = null
    }
    i++
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = readFileSync(`${ROOT}amplify.jsonc`, 'utf8')
  const lines = trailingCommas(text)
  if (lines.length === 0) {
    console.log('amplify.jsonc has no trailing commas.')
  } else {
    console.error(`amplify.jsonc has a trailing comma on line(s): ${lines.join(', ')}`)
    process.exit(1)
  }
}
