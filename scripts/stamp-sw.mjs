// Gives each build its own service worker cache name, so a new build never reads an old build's files.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export const PLACEHOLDER = '__BUILD_ID__'

/** Every file under a directory, sorted, as paths relative to it. */
function listFiles(dir, root = dir) {
  return readdirSync(dir, { withFileTypes: true })
    .toSorted((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) =>
      e.isDirectory() ? listFiles(join(dir, e.name), root) : [relative(root, join(dir, e.name))],
    )
}

/** Short content hash of the built files other than the worker itself. */
export function buildId(dir) {
  const hash = createHash('sha256')
  for (const file of listFiles(dir).filter((f) => f !== 'sw.js')) {
    hash.update(file)
    hash.update(readFileSync(join(dir, file)))
  }
  return hash.digest('hex').slice(0, 12)
}

export function stampSource(source, id) {
  if (!source.includes(PLACEHOLDER)) throw new Error(`sw.js has no ${PLACEHOLDER} to stamp`)
  return source.replaceAll(PLACEHOLDER, id)
}

/** Rewrites dir/sw.js in place and returns the id it used. */
export function stampServiceWorker(dir) {
  const path = join(dir, 'sw.js')
  const id = buildId(dir)
  writeFileSync(path, stampSource(readFileSync(path, 'utf8'), id))
  return id
}
