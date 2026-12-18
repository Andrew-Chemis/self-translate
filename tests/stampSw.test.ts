import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stampServiceWorker } from '../scripts/stamp-sw.mjs'

const SW = readFileSync('public/sw.js', 'utf8')

function fakeBuild(bundle: string) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'sw.js'), SW)
  writeFileSync(join(dir, 'index.html'), '<html></html>')
  writeFileSync(join(dir, 'assets', 'index.js'), bundle)
  return dir
}

function cacheName(dir: string): string {
  return /const CACHE = '([^']+)'/.exec(readFileSync(join(dir, 'sw.js'), 'utf8'))?.[1] ?? ''
}

describe('service worker stamp', () => {
  it('gives a new build a new cache name and the same build the same one', () => {
    const a = fakeBuild('one')
    const b = fakeBuild('two')
    const c = fakeBuild('one')
    for (const d of [a, b, c]) stampServiceWorker(d)
    expect(cacheName(a)).not.toBe(cacheName(b))
    expect(cacheName(a)).toBe(cacheName(c))
    expect(cacheName(a)).not.toContain('__BUILD_ID__')
  })

  it('serves only /assets/ cache-first and deletes other caches on activate', () => {
    expect(SW).toContain("url.pathname.startsWith('/assets/')")
    expect(SW).toContain('k !== CACHE')
    expect(SW.match(/ignoreVary: true/g)?.length).toBeGreaterThanOrEqual(3)
  })
})
