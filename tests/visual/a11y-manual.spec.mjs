import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { COMBOS, STATES, setCombo } from './axe.mjs'
import {
  focusRings,
  japaneseTags,
  noMotion,
  reflow,
  skipLink,
  latinTags,
  structure,
  targetSize,
  textSpacing,
} from './a11y-checks.mjs'
import { launch, makeEnv, openExample } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const WIDE = [...COMBOS, ['dark', 320, 640], ['light', 320, 640]]

// The criteria axe cannot decide. Each state is opened once and probed in every colour scheme and
// width, plus at 320 px for reflow and text spacing.
describe('accessibility (criteria checked by hand, see docs/accessibility.md)', () => {
  for (const [state, open] of STATES) {
    it(`${state}: target size, focus rings, reflow, text spacing, structure, language, motion`, async () => {
      const [scheme, w, h] = COMBOS[0]
      const e = await makeEnv({ browser, scheme, w, h })
      try {
        await setCombo(e.page, COMBOS[0])
        await open(e)
        const found = []
        const add = (where, kind, list) => found.push(...list.map((x) => `${where} ${kind}: ${x}`))
        for (const combo of WIDE) {
          await setCombo(e.page, combo)
          const where = `${state} ${combo[0]} ${combo[1]}`
          add(where, 'target size', await targetSize(e.page))
          add(where, 'reflow', await reflow(e.page))
          add(where, 'text spacing', await textSpacing(e.page))
          add(where, 'motion', await noMotion(e.page))
          add(where, 'structure', await structure(e.page))
          add(where, 'language', await japaneseTags(e.page))
        }
        await setCombo(e.page, COMBOS[0])
        add(state, 'skip link', await skipLink(e.page))
        add(state, 'focus ring', await focusRings(e.page))
        assert.deepEqual(found, [])
      } finally {
        await e.close()
      }
    })
  }

  for (const [name, tag] of [
    ['Spanish', 'es'],
    ['Italian', 'it'],
  ]) {
    it(`a ${name} card tags its target text lang="${tag}"`, async () => {
      const e = await makeEnv({ browser, scheme: 'light', w: 390, h: 844 })
      try {
        await e.go('/')
        await e.page.getByRole('radio', { name }).click()
        await openExample(e)
        assert.deepEqual(await latinTags(e.page, tag), [])
      } finally {
        await e.close()
      }
    })
  }

  it('keeps every keyboard stop clear of the fixed bars at 320x256', async () => {
    const e = await makeEnv({ browser, scheme: 'light', w: 320, h: 256 })
    try {
      await openExample(e)
      const hidden = []
      let stops = 0
      for (let i = 0; i < 40; i++) {
        await e.page.keyboard.press('Tab')
        const at = await e.page.evaluate(() => {
          const el = document.activeElement
          if (!el || el === document.body) return null
          const r = el.getBoundingClientRect()
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          return {
            name: el.textContent.trim().slice(0, 30),
            clear: hit !== null && (el.contains(hit) || hit.contains(el)),
          }
        })
        if (!at) break
        stops++
        if (!at.clear) hidden.push(at.name)
      }
      assert.ok(stops >= 12, `${stops} stops`)
      assert.deepEqual(hidden, [])
    } finally {
      await e.close()
    }
  })

  it('shows what is selected in high contrast mode', async () => {
    const e = await makeEnv({ browser, scheme: 'light', w: 390, h: 844 })
    try {
      await openExample(e)
      await e.page.emulateMedia({ forcedColors: 'active' })
      const [on, off, tab, other] = await e.page.evaluate(() => [
        getComputedStyle(document.querySelector('.seg.active')).backgroundColor,
        getComputedStyle(document.querySelector('.seg:not(.active)')).backgroundColor,
        getComputedStyle(document.querySelector('.nav.active')).borderTopColor,
        getComputedStyle(document.querySelector('.nav:not(.active)')).borderTopColor,
      ])
      assert.notEqual(on, off)
      assert.notEqual(tab, other)
    } finally {
      await e.close()
    }
  })
})
