// The WCAG criteria axe cannot decide, as in-page probes. Each returns a list of problems (empty is a pass).

/** 2.5.5: every control is 44 by 44 CSS px. A word inside a running sentence is exempt (inline target). */
export const targetSize = (page) =>
  page.evaluate(() => {
    const sel = 'button, a[href], select, textarea, input, [role=radio], [role=tab]'
    const bad = []
    for (const el of document.querySelectorAll(sel)) {
      if (el.matches('.sentence-word, .skip-link')) continue
      const box = el.type === 'checkbox' ? (el.closest('label') ?? el) : el
      const r = box.getBoundingClientRect()
      if (r.width <= 1 || r.height <= 1) continue // visually hidden
      if (r.width < 43.5 || r.height < 43.5)
        bad.push(
          `${el.tagName.toLowerCase()}.${el.className} ${Math.round(r.width)}x${Math.round(r.height)}`,
        )
    }
    return bad
  })

/** 2.4.7 and 2.4.13: tab through the page; each stop must draw a ring of at least 2 px that is not clipped away. */
export async function focusRings(page, stops = 40) {
  const bad = []
  await page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
    document.body.removeAttribute('tabindex')
  })
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      return {
        name: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60),
        style: s.outlineStyle,
        width: parseFloat(s.outlineWidth),
        color: s.outlineColor,
        seen: el.getBoundingClientRect().width > 0,
      }
    })
    if (r === null) break
    if (r.style === 'none' || r.width < 2 || !r.seen)
      bad.push(`${r.name} outline ${r.style} ${r.width}px`)
  }
  return bad
}

/** 2.4.1: the first Tab stop is a visible skip link and activating it moves focus into main. */
export async function skipLink(page) {
  await page.evaluate(() => {
    // park the sequential-focus starting point on the body, so the next Tab is the first stop
    document.body.tabIndex = -1
    document.body.focus()
    document.body.removeAttribute('tabindex')
    window.scrollTo(0, 0)
  })
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => {
    const el = document.activeElement
    const r = el.getBoundingClientRect()
    return { cls: el.className, top: r.top, label: el.textContent.trim() }
  })
  const bad = []
  if (first.cls !== 'skip-link') bad.push(`first tab stop is ${first.cls}`)
  else if (first.top < 0) bad.push('skip link is off screen when focused')
  await page.keyboard.press('Enter')
  const landed = await page.evaluate(() => document.activeElement?.id)
  if (landed !== 'main') bad.push(`skip link lands on ${landed}`)
  return bad
}

/** 1.3.1, 2.4.1, 2.4.6: one banner, main, nav and contentinfo; one h1; heading levels never jump down by two. */
export const structure = (page) =>
  page.evaluate(() => {
    const bad = []
    const count = (sel) => document.querySelectorAll(sel).length
    for (const [name, sel] of [
      ['main', 'main'],
      ['banner', 'header:not(main header, section header, article header)'],
      ['nav', 'nav'],
      ['contentinfo', 'footer:not(main footer, section footer, article footer)'],
    ])
      if (count(sel) !== 1) bad.push(`${count(sel)} ${name} landmarks`)
    let last = 0
    for (const h of document.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      const level = Number(h.tagName[1])
      if (level > last + 1)
        bad.push(`${h.tagName} "${h.textContent.slice(0, 30)}" follows level ${last}`)
      last = level
    }
    if (count('h1') !== 1) bad.push(`${count('h1')} h1 headings`)
    return bad
  })

/** 1.4.10: at 320 px wide nothing scrolls sideways. */
export const reflow = (page) =>
  page.evaluate(() => {
    const el = document.scrollingElement
    return el.scrollWidth > el.clientWidth + 1
      ? [`scrollWidth ${el.scrollWidth} > ${el.clientWidth}`]
      : []
  })

const SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-bottom: 2em !important; }`

/** 1.4.12: with the text spacing override on, nothing scrolls sideways and no box clips its own text. */
export async function textSpacing(page) {
  const tag = await page.addStyleTag({ content: SPACING })
  try {
    return await page.evaluate(() => {
      const bad = []
      const el = document.scrollingElement
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`page scrolls sideways (${el.scrollWidth})`)
      for (const n of document.querySelectorAll('body *')) {
        const s = getComputedStyle(n)
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
        if (n.matches('.sr-only') || n.scrollWidth <= 1) continue
        if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)
          if (s.overflowX === 'hidden' || s.overflowY === 'hidden')
            bad.push(`${n.tagName.toLowerCase()}.${n.className} clips`)
      }
      return bad
    })
  } finally {
    await tag.evaluate((n) => n.remove())
  }
}

/** 2.3.3: with reduced motion asked for, no animation is running. */
export const noMotion = (page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1,
      )
      .map((a) => a.animationName ?? a.constructor.name),
  )

/** 3.1.2: Japanese characters sit under lang="ja". */
export const japaneseTags = (page) =>
  page.evaluate(() => {
    const bad = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!/[\u3040-\u30ff\u4e00-\u9fff]/.test(n.textContent)) continue
      const tag = n.parentElement.closest('[lang]')?.getAttribute('lang') ?? ''
      if (!tag.startsWith('ja')) bad.push(`"${n.textContent.slice(0, 20)}" is under lang="${tag}"`)
    }
    return bad
  })

/** 3.1.2: the target-language text of a Spanish or Italian card is tagged with its language. */
export const latinTags = (page, want) =>
  page.evaluate((prefix) => {
    const els = document.querySelectorAll('.sentence, .chunk-target, .gloss-word')
    if (els.length === 0) return ['no target text found']
    return [...els]
      .filter((el) => !(el.closest('[lang]')?.getAttribute('lang') ?? '').startsWith(prefix))
      .map((el) => `${el.className} is not lang="${prefix}"`)
  }, want)
