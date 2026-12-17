// Renders public/og.png (1200x630) from an inline HTML card in the app's colours: no external assets.
// Uses the pre-installed Playwright library (see tests/visual/playwright.mjs); downloads nothing.
import { writeFileSync } from 'node:fs'
import { available, chromium } from '../tests/visual/playwright.mjs'

if (!available) {
  console.error('The playwright library was not found (set PLAYWRIGHT_MODULE).')
  process.exit(1)
}

const card = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; background: #11181f; color: #e8eef3;
    font: 32px/1.4 system-ui, sans-serif; padding: 72px; display: flex; flex-direction: column;
    justify-content: space-between }
  h1 { font-size: 84px; line-height: 1.1; color: #5aa7d6 }
  p { color: #9aabba; max-width: 900px }
  .card { background: #1a232c; border: 2px solid #2d3a46; border-radius: 24px; padding: 28px 36px }
  .en { color: #9aabba; font-size: 28px }
  .ja { font-size: 52px; margin-top: 4px }
  .foot { font-size: 28px; color: #9aabba }
</style>
<div><h1>Self-translate</h1>
<p>Learn Japanese or Spanish from the sentences you actually say.</p></div>
<div class="card"><div class="en">Nice to meet you.</div><div class="ja">はじめまして。</div></div>
<div class="foot">self-translate.amplify.app &middot; No account needed</div>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(card)
  writeFileSync('public/og.png', await page.screenshot({ type: 'png' }))
} finally {
  await browser.close()
}
console.log('wrote public/og.png')
