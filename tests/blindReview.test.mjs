import { afterEach, describe, expect, it } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRESS_RELEASE, SHOTS_DIR, prepare, uiChangedAt } from '../scripts/blind-review.mjs'

const made = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'br-test-'))
  made.push(d)
  return d
}
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

/** A repo-shaped folder with a press release, a prompt template and `n` screenshots at `mtime` seconds. */
function fixture(n, mtime, { release = true } = {}) {
  const root = tmp()
  mkdirSync(join(root, SHOTS_DIR), { recursive: true })
  mkdirSync(join(root, 'scripts'))
  writeFileSync(join(root, 'scripts/blind-review-prompt.md'), '# Blind review\n')
  if (release) {
    mkdirSync(join(root, PRESS_RELEASE, '..'), { recursive: true })
    writeFileSync(join(root, PRESS_RELEASE), '# Release\n')
  }
  for (let i = 0; i < n; i++) {
    const f = join(root, SHOTS_DIR, `shot-${i}.png`)
    writeFileSync(f, 'png')
    utimesSync(f, mtime, mtime)
  }
  return root
}

describe('blind review preparation', () => {
  it('copies the press release and the fresh screenshots and writes a prompt, without any network', () => {
    const root = fixture(4, 2000)
    const r = prepare({ root, min: 3, changedAt: 1_000_000 })
    expect(r.screenshots).toBe(4)
    expect(readdirSync(join(r.folder, 'screenshots')).length).toBe(4)
    expect(readFileSync(join(r.folder, 'press-release.md'), 'utf8')).toBe('# Release\n')
    const prompt = readFileSync(r.prompt, 'utf8')
    expect(prompt).toMatch(/# Blind review/)
    expect(prompt).toMatch(/- screenshots\/shot-0\.png/)
    made.push(r.folder)
  })

  it('fails with "rebuild screenshots" when too few are newer than the last UI change', () => {
    const root = fixture(5, 1000)
    expect(() => prepare({ root, min: 3, changedAt: 2_000_000 })).toThrow(/rebuild screenshots/)
    expect(() => prepare({ root, min: 3, changedAt: 2_000_000 })).toThrow(/only 0 of 5/)
  })

  it('counts only the fresh ones toward the minimum, and leaves stale ones out', () => {
    const root = fixture(2, 1000)
    writeFileSync(join(root, SHOTS_DIR, 'new.png'), 'png')
    expect(() => prepare({ root, min: 2, changedAt: 1_500_000 })).toThrow(/only 1 of 3/)
    const r = prepare({ root, min: 1, changedAt: 1_500_000 })
    expect(readdirSync(join(r.folder, 'screenshots'))).toEqual(['new.png'])
    made.push(r.folder)
  })

  it('fails when the press release or the screenshots folder is missing', () => {
    expect(() =>
      prepare({ root: fixture(3, 2000, { release: false }), min: 1, changedAt: 0 }),
    ).toThrow(/press release is missing/)
    const bare = tmp()
    mkdirSync(join(bare, PRESS_RELEASE, '..'), { recursive: true })
    writeFileSync(join(bare, PRESS_RELEASE), 'x')
    expect(() => prepare({ root: bare, min: 1, changedAt: 0 })).toThrow(/rebuild screenshots/)
    expect(existsSync(join(bare, SHOTS_DIR))).toBe(false)
  })

  it('takes the later of the last commit and a modified UI file as the change time', () => {
    const root = tmp()
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src/a.ts'), 'x')
    utimesSync(join(root, 'src/a.ts'), 5000, 5000)
    const run = (args) => (args[0] === 'log' ? '1000\n' : ' M src/a.ts\0')
    expect(uiChangedAt(root, run)).toBe(5_000_000)
    expect(uiChangedAt(root, (args) => (args[0] === 'log' ? '9000\n' : ''))).toBe(9_000_000)
  })
})
