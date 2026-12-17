#!/usr/bin/env node
// Scans tracked files for account IDs (12-digit numbers), AWS keys, private keys and email
// addresses. Migration filenames and 14-digit timestamps are not 12-digit numbers, so they pass.
import { fileURLToPath } from 'node:url'
import { SKIP_SCAN, readText, repoFiles, scanText } from './lib/repo.mjs'

export function scanRepo() {
  const found = []
  for (const file of repoFiles()) {
    if (SKIP_SCAN.test(file)) continue
    const text = readText(file)
    if (text === null) continue
    for (const f of scanText(text)) found.push({ file, ...f })
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = scanRepo()
  if (found.length === 0) {
    console.log('No secrets, account IDs or email addresses found.')
  } else {
    for (const f of found) console.error(`${f.file}:${f.line}: ${f.rule}: ${f.match}`)
    console.error(`\n${found.length} finding(s). Remove them, or use an allowed placeholder.`)
    process.exit(1)
  }
}
