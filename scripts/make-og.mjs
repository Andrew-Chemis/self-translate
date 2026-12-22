// Renders public/og.png (1200x630) from an inline HTML card in the app's colours: no external assets.
// Uses the pre-installed Playwright library (see tests/visual/playwright.mjs); downloads nothing.
import { writeFileSync } from 'node:fs'
import { available, chromium } from '../tests/visual/playwright.mjs'

if (!available) {
  console.error('The playwright library was not found (set PLAYWRIGHT_MODULE).')
  process.exit(1)
}

// The sample phrase e-lost-my-bag, one chunk per step, last chunk first.
const CHUNKS = ['電車で', 'カバンを', '落とした', '気がします']
const steps = CHUNKS.map((_, i) => {
  const from = CHUNKS.length - 1 - i
  return `<li><b>${CHUNKS[from]}</b>${CHUNKS.slice(from + 1).join('')}</li>`
}).join('')

const card = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0 }
  body { width: 1200px; height: 630px; background: #211b70; color: #fff; padding: 56px 64px;
    font: 30px/1.3 system-ui, -apple-system, 'Segoe UI', Roboto, 'Hiragino Sans', 'Noto Sans JP', sans-serif;
    display: flex; flex-direction: column; justify-content: space-between }
  h1 { font-size: 72px; line-height: 1.04; letter-spacing: -0.028em; max-width: 900px }
  ul { list-style: none; display: grid; gap: 10px; font-size: 46px; font-weight: 600; line-height: 1.2 }
  li { text-align: right; white-space: nowrap }
  b { display: inline-block; background: #fff; color: #171252; border-radius: 8px; padding: 5px 12px; margin-right: 6px; font-weight: 600 }
  p { color: #e4e3ff }
</style>
<h1>Learn to say your own sentences</h1>
<ul lang="ja">${steps}</ul>
<p>Self-translate. Japanese, Spanish and Italian. Free, no account.</p>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(card)
  writeFileSync('public/og.png', await page.screenshot({ type: 'png' }))
} finally {
  await browser.close()
}
console.log('wrote public/og.png')
