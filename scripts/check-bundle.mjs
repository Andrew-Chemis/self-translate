#!/usr/bin/env node
// Bundle budget: the JavaScript the first screen loads (the entry script and its modulepreloads
// in dist/index.html), gzipped, may be at most the baseline plus 10%. Run after `pnpm run build`.
// When a deliberate change moves the baseline, remeasure with this script and edit the number.
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'

/** Measured 2026-12-18 on the entry chunk and its preloads. */
export const BASELINE_GZIP_BYTES = 135_694
export const MARGIN = 0.1

/** Paths of the scripts index.html loads before anything is tapped. */
export function initialScripts(html) {
  const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? []
  return tags
    .filter((t) => /<script\b[^>]*type="module"/.test(t) || /rel="modulepreload"/.test(t))
    .map((t) => /(?:src|href)="([^"]+)"/.exec(t)?.[1])
    .filter(Boolean)
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`

export function initialGzipBytes(root = ROOT) {
  const html = readFileSync(`${root}dist/index.html`, 'utf8')
  const files = initialScripts(html)
  const bytes = files.reduce((sum, f) => sum + gzipSync(readFileSync(`${root}dist${f}`)).length, 0)
  return { bytes, files }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(`${ROOT}dist/index.html`)) {
    console.error('dist/ is missing: run `pnpm run build` first.')
    process.exit(1)
  }
  const { bytes, files } = initialGzipBytes()
  const limit = Math.floor(BASELINE_GZIP_BYTES * (1 + MARGIN))
  console.log(
    `initial JS ${kb(bytes)} gzip over ${files.length} files; budget ${kb(limit)} (baseline ${kb(BASELINE_GZIP_BYTES)} + 10%)`,
  )
  if (bytes > limit) {
    console.error(
      `over budget by ${kb(bytes - limit)}. Trim the entry chunk, or remeasure on purpose.`,
    )
    process.exit(1)
  }
}
