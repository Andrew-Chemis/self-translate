#!/usr/bin/env node
// Fails when UI copy, the README, the press release or llms.txt claims to grade pronunciation.
// A deliberate use carries `honesty-ok` on its line; rules and scope are in scripts/lib/honesty.mjs.
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'
import { honestyFindings, honestyTargets } from './lib/honesty.mjs'

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = honestyFindings(ROOT)
  for (const f of found) console.error(`${f.file}:${f.line} ${f.rule} "${f.text}"`)
  if (found.length > 0) {
    console.error(
      `${found.length} claim(s) of grading pronunciation. The app shows the words a speech engine heard, never a grade; mark a deliberate use with honesty-ok.`,
    )
    process.exit(1)
  }
  console.log(`No pronunciation-grade claims in ${honestyTargets(ROOT).length} files.`)
}
