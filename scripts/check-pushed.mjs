#!/usr/bin/env node
// Pre-push: scans the added lines of every commit being pushed, so a secret that a later commit
// removed (and the working-tree scan therefore no longer sees) still blocks the push. Reads git's
// ref pairs from stdin: `<local ref> <local sha> <remote ref> <remote sha>`.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ROOT, SKIP_SCAN, scanText } from './lib/repo.mjs'

const ZERO = /^0+$/

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 })

function hasRef(ref, cwd) {
  try {
    git(['rev-parse', '--verify', '--quiet', ref], cwd)
    return true
  } catch {
    return false
  }
}

/** Revision arguments for the commits one ref update would publish. */
export function revisionRange(localSha, remoteSha, cwd = ROOT) {
  if (ZERO.test(localSha)) return null
  const known = !ZERO.test(remoteSha) && hasRef(`${remoteSha}^{commit}`, cwd)
  if (known) return [`${remoteSha}..${localSha}`]
  // A new branch, or a remote commit this clone does not have: everything not on origin/main.
  return hasRef('origin/main', cwd) ? [localSha, '--not', 'origin/main'] : [localSha]
}

/** Findings in the added lines of a `git log -p` output made with `--format=commit %H`. */
export function scanPatch(patch) {
  const found = []
  let commit = ''
  let file = ''
  let skip = false
  for (const line of patch.split('\n')) {
    if (line.startsWith('commit ')) commit = line.slice(7, 14)
    else if (line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '')
      skip = SKIP_SCAN.test(file) || line === '+++ /dev/null'
    } else if (line.startsWith('+') && !skip) {
      for (const f of scanText(line.slice(1))) found.push({ commit, file, ...f })
    }
  }
  return found
}

export function scanPushed(stdin, cwd = ROOT) {
  const found = []
  for (const row of stdin.split('\n')) {
    const [, localSha, , remoteSha] = row.trim().split(/\s+/)
    if (!localSha) continue
    const range = revisionRange(localSha, remoteSha ?? '0', cwd)
    if (!range) continue
    const patch = git(['log', '-p', '--no-color', '--format=commit %H', ...range], cwd)
    found.push(...scanPatch(patch))
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  const found = scanPushed(input)
  if (found.length === 0) {
    console.log('No secrets, account IDs or email addresses in the commits being pushed.')
  } else {
    for (const f of found) console.error(`${f.commit} ${f.file}: ${f.rule}: ${f.match}`)
    console.error(
      `\n${found.length} finding(s) in commits being pushed. Rewriting history is not allowed here:` +
        ' ask for guidance, because a pushed secret is already leaked.',
    )
    process.exit(1)
  }
}
