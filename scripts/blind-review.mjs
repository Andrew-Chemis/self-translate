#!/usr/bin/env node
// Prepares a blind review without calling any model: copies the press release and the fresh
// screenshots into a temp folder with a prompt that a reviewer with no context reads.
//   node scripts/blind-review.mjs [--min <screenshots, default 20>] [--out <folder>]
// Fails when the press release is missing or fewer than --min screenshots are newer than the latest
// change to src/ or shared/ (the UI and its copy): rebuild them with `pnpm run build && pnpm run test:visual`.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { ROOT, git } from './lib/repo.mjs'

export const PRESS_RELEASE = '.kiro/specs/self-translate-blind-prfaq/press-release.md'
export const SHOTS_DIR = 'tests/visual/out'
export const UI_PATHS = ['src', 'shared']
export const DEFAULT_MIN = 20

/** When the UI last changed, in ms: the latest commit touching it, or a modified file that is newer. */
export function uiChangedAt(root, run = (args) => git(args, root)) {
  const commit = Number(run(['log', '-1', '--format=%ct', '--', ...UI_PATHS]).trim() || 0) * 1000
  const dirty = run(['status', '--porcelain', '-z', '--', ...UI_PATHS])
    .split('\0')
    .filter(Boolean)
    .map((l) => l.slice(3))
    .map((f) => {
      try {
        return statSync(join(root, f)).mtimeMs
      } catch {
        return 0
      }
    })
  return Math.max(commit, ...dirty)
}

/** The folder's screenshots as `{name, mtimeMs}`, newest first. */
export function listShots(root) {
  const dir = join(root, SHOTS_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .map((name) => ({ name, mtimeMs: statSync(join(dir, name)).mtimeMs }))
    .toSorted((a, b) => b.mtimeMs - a.mtimeMs)
}

/** Copies the inputs into `out` and writes its prompt; throws with the reason when the inputs are not ready. */
export function prepare({
  root = ROOT,
  min = DEFAULT_MIN,
  out,
  changedAt = uiChangedAt(root),
} = {}) {
  if (!existsSync(join(root, PRESS_RELEASE)))
    throw new Error(`the press release is missing: ${PRESS_RELEASE}`)
  const all = listShots(root)
  const fresh = all.filter((s) => s.mtimeMs > changedAt)
  if (fresh.length < min) {
    const when = changedAt ? new Date(changedAt).toISOString() : 'never'
    throw new Error(
      `only ${fresh.length} of ${all.length} screenshots in ${SHOTS_DIR}/ are newer than the last change to ${UI_PATHS.join(' or ')}/ (${when}), and ${min} are needed: rebuild screenshots with \`pnpm run build && pnpm run test:visual\`.`,
    )
  }
  const folder = out ?? mkdtempSync(join(tmpdir(), 'blind-review-'))
  mkdirSync(join(folder, 'screenshots'), { recursive: true })
  copyFileSync(join(root, PRESS_RELEASE), join(folder, 'press-release.md'))
  for (const s of fresh)
    copyFileSync(join(root, SHOTS_DIR, s.name), join(folder, 'screenshots', s.name))
  const prompt = join(folder, 'PROMPT.md')
  const names = fresh.map((s) => s.name).toSorted()
  writeFileSync(
    prompt,
    `${readFileSync(join(root, 'scripts/blind-review-prompt.md'), 'utf8')}\n## Files\n\n- press-release.md\n${names.map((n) => `- screenshots/${n}`).join('\n')}\n`,
  )
  return { folder, prompt, screenshots: names.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { min, out } = parseArgs({
    options: { min: { type: 'string', default: String(DEFAULT_MIN) }, out: { type: 'string' } },
  }).values
  try {
    const r = prepare({ min: Number(min), ...(out ? { out } : {}) })
    console.log(
      `Folder: ${r.folder}\nPrompt: ${r.prompt}\n${r.screenshots} screenshots and the press release.`,
    )
    console.log('Give the folder to a fresh reviewer with no other context; no model was called.')
  } catch (err) {
    console.error(`blind-review: ${err.message}`)
    process.exit(1)
  }
}
