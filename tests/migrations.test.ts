import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const dir = new URL('../migrations/', import.meta.url)
const files = readdirSync(dir).toSorted()
const all = files.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n')

describe('migrations', () => {
  it('are ordered and unique by timestamp', () => {
    const stamps = files.map((f) => f.split('_')[0])
    expect(new Set(stamps).size).toBe(stamps.length)
    expect(files).toEqual([...files].toSorted())
  })

  it("delete a user's phrases and usage rows with the user", () => {
    const phrases = /create table public\.phrases \([\s\S]*?\);/.exec(all)?.[0] ?? ''
    const usage = /create table public\.usage_daily \([\s\S]*?\);/.exec(all)?.[0] ?? ''
    expect(phrases).toMatch(/owner_id text[^\n]*references auth\."user"\(id\) on delete cascade/)
    expect(usage).toMatch(/owner_id text references auth\."user"\(id\) on delete cascade/)
  })

  it('define the usage functions for service_role only', () => {
    for (const fn of ['consume_usage', 'refund_usage', 'usage_today', 'usage_costs_today']) {
      expect(all).toMatch(new RegExp(`create (or replace )?function public\\.${fn}\\(`))
      expect(all).toMatch(
        new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role`),
      )
    }
  })
})
