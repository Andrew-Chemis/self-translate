#!/usr/bin/env node
// Records docs/media/demo.gif: the mocked app at phone size, from the Speak screen to a graded Say it
// answer. Run it after a UI change, then commit the GIF. Needs the built dist/ (pnpm run build).
// It uses the mock layer from tests/visual, so it makes no network call and spends nothing.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'

export const OUT = `${ROOT}docs/media/demo.gif`
export const MAX_BYTES = 2 * 1024 * 1024
const SCALE = 1
const W = 390
const H = 844

/** gifenc ships CommonJS and ES builds; take whichever shape this loader hands back. */
async function loadGifenc() {
  const mod = await import('gifenc')
  return mod.GIFEncoder ? mod : mod.default
}

/** Screenshots are PNG; a blank page decodes and shrinks one into raw RGBA without a PNG library. */
async function toRgba(helper, png, w, h) {
  const b64 = await helper.evaluate(
    async ([data, width, height]) => {
      const img = new Image()
      img.src = `data:image/png;base64,${data}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, width, height)
      const px = ctx.getImageData(0, 0, width, height).data
      let s = ''
      for (let i = 0; i < px.length; i += 0x8000)
        s += String.fromCharCode(...px.subarray(i, i + 0x8000))
      return btoa(s)
    },
    [png.toString('base64'), w, h],
  )
  return new Uint8ClampedArray(Buffer.from(b64, 'base64'))
}

async function main() {
  if (!existsSync(`${ROOT}dist/index.html`))
    throw new Error('dist/ is missing: run pnpm run build first.')
  const { GIFEncoder, quantize, applyPalette } = await loadGifenc()
  const { available, chromium } = await import('../tests/visual/playwright.mjs')
  if (!available) throw new Error('the playwright library was not found (set PLAYWRIGHT_MODULE)')
  const { freePort, startPreview } = await import('../tests/visual/preview.mjs')
  const preview = await startPreview(await freePort())
  process.env.VISUAL_BASE_URL = preview.base
  const { makeEnv, settle } = await import('../tests/visual/mocks.mjs')
  const browser = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  try {
    const e = await makeEnv({ browser, scheme: 'light', w: W, h: H })
    const helper = await (await browser.newContext()).newPage()
    const w = Math.round(W * SCALE)
    const h = Math.round(H * SCALE)
    const gif = GIFEncoder()
    const frame = async (ms) => {
      await settle(e.page)
      const rgba = await toRgba(helper, await e.page.screenshot(), w, h)
      const palette = quantize(rgba, 128)
      gif.writeFrame(applyPalette(rgba, palette), w, h, { palette, delay: ms })
    }
    const page = e.page
    await e.go('/')
    await frame(1500)
    // An example the mock lexicon covers, so the result matches the sentence; the typed answer below matches it too.
    await page.locator('.example-btn', { hasText: 'Nice to meet you.' }).first().click()
    await page.waitForSelector('.phrase .result .playbar')
    await frame(2000)
    await page.locator('.playbar [role=radio]').first().click()
    await page.waitForTimeout(400)
    await frame(1200)
    await page.getByRole('button', { name: 'Build up' }).click()
    await page.waitForTimeout(600)
    await frame(1200)
    await page.getByRole('button', { name: 'Stop' }).click()
    await page.getByRole('radio', { name: 'Say it in Japanese' }).click()
    await frame(1500)
    await page.getByRole('button', { name: 'Type it instead' }).click()
    await page.getByLabel('Type your answer in Japanese').fill('はじめまして。')
    await frame(1500)
    e.state.checkResult = {
      back_translation: 'Nice to meet you.',
      verdict: 'correct',
      note: 'Natural and polite for a first meeting.',
    }
    await page.getByRole('button', { name: 'Check' }).click()
    await page.locator('.grade:not(:empty)').waitFor()
    await frame(3000)
    gif.finish()
    const bytes = Buffer.from(gif.bytes())
    if (bytes.length >= MAX_BYTES)
      throw new Error(`the GIF is ${(bytes.length / 1048576).toFixed(1)} MB; the limit is 2 MB`)
    mkdirSync(`${ROOT}docs/media`, { recursive: true })
    writeFileSync(OUT, bytes)
    console.log(`wrote docs/media/demo.gif (${(bytes.length / 1024).toFixed(0)} KB)`)
  } finally {
    await browser.close()
    preview.stop()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
