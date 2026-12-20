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
  body { width: 1200px; height: 630px; background: #0b0d12; color: #f2f4f8;
    font: 32px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, 'Hiragino Sans', 'Noto Sans JP', sans-serif;
    padding: 72px; display: flex; flex-direction: column; justify-content: space-between }
  h1 { font-size: 84px; line-height: 1.1; letter-spacing: -0.02em; color: #b0b8ff }
  p { color: #b7becc; max-width: 900px }
  .card { background: #171b25; border-radius: 12px; padding: 28px 36px }
  .en { color: #b7becc; font-size: 28px; font-weight: 600 }
  .ja { font-size: 56px; line-height: 2; font-weight: 500 }
  rt { font-size: 18px; font-weight: 400; color: #b7becc }
  .foot { font-size: 28px; color: #b7becc }
</style>
<div><h1>Self-translate</h1>
<p>Learn Japanese, Spanish or Italian from the sentences you actually say.</p></div>
<div class="card"><div class="en">Water, please.</div><div class="ja">お<ruby>水<rt>みず</rt></ruby>をください。</div></div>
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
