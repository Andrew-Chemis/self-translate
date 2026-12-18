#!/usr/bin/env node
// `prepare` script: points git at .githooks/. Does nothing outside a git checkout (an install
// from a tarball, a CI cache) and never fails the install.
import { chmodSync, existsSync } from 'node:fs'
import { ROOT, git } from './lib/repo.mjs'

try {
  git(['rev-parse', '--git-dir'])
  git(['config', 'core.hooksPath', '.githooks'])
  if (existsSync(`${ROOT}.githooks/pre-push`)) chmodSync(`${ROOT}.githooks/pre-push`, 0o755)
} catch {
  // not a git checkout, or git is missing
}
