import { describe, expect, it } from 'vitest'
import { initialScripts } from '../scripts/check-bundle.mjs'

describe('bundle budget', () => {
  it('reads the entry script and the modulepreloads, and nothing lazy', () => {
    const html = `<head><script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/rt-b.js">
      <link rel="stylesheet" crossorigin href="/assets/index-c.css">
      <link rel="icon" href="/favicon.svg"></head>`
    expect(initialScripts(html)).toEqual(['/assets/index-a.js', '/assets/rt-b.js'])
  })
})
