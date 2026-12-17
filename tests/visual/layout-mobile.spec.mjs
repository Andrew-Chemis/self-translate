import { after, before } from 'node:test'
import { MOBILE, launch } from './helpers.mjs'
import { layoutStability } from './stability.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

layoutStability('390x844', MOBILE, () => browser)
