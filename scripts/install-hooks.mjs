#!/usr/bin/env node
// `prepare` script: points git at .githooks/. Does nothing outside a git checkout (an install
// from a tarball, a CI cache) and never fails the install.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
try {
  execFileSync('git', ['rev-parse', '--git-dir'], { cwd: root, stdio: 'ignore' })
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' })
  if (existsSync(`${root}.githooks/pre-push`)) chmodSync(`${root}.githooks/pre-push`, 0o755)
} catch {
  // not a git checkout, or git is missing
}
