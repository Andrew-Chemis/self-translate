import { after, before } from 'node:test'
import { DESKTOP, launch } from './helpers.mjs'
import { layoutStability } from './stability.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

layoutStability('1280x800', DESKTOP, () => browser)
