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

  it('enable row level security on every table', () => {
    const tables = [...all.matchAll(/create table public\.(\w+)/g)].map((m) => m[1])
    expect(tables.toSorted()).toEqual(['example_phrases', 'phrases', 'usage_daily'])
    for (const table of tables) {
      expect(all).toContain(`alter table public.${table} enable row level security`)
    }
  })

  it('keep usage counters and stored examples out of reach of users', () => {
    expect(all).not.toMatch(/create policy[^;]*(usage_daily|example_phrases)/)
    expect(all).not.toMatch(
      /grant [^;]*on public\.(usage_daily|example_phrases) to (anon|authenticated)/,
    )
  })

  it('revoke the service functions from everyone but service_role', () => {
    for (const fn of ['consume_usage', 'refund_usage', 'usage_today', 'usage_costs_today']) {
      expect(all).toMatch(new RegExp(`revoke all on function public\\.${fn}\\(`))
      expect(all).toMatch(
        new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role`),
      )
    }
  })

  it('never leave a security definer function on a mutable search_path', () => {
    const defs = all.split(/create (?:or replace )?function /).slice(1)
    const latest = new Map<string, string>()
    for (const def of defs) latest.set(/^public\.(\w+)\(/.exec(def)?.[1] ?? '', def)
    for (const [name, def] of latest) {
      if (/security definer/.test(def)) {
        expect(def, name).toMatch(/set search_path = ''/)
      }
    }
  })

  it('limit what a signed-in user can update on phrases to the columns the client writes', () => {
    expect(all).toContain('revoke update on public.phrases from authenticated')
    expect(all).toMatch(
      /grant update \(practice_again, last_practiced_at\) on public\.phrases to authenticated/,
    )
  })

  it('grant the practice-tracking columns the client writes, and the atomic counter', () => {
    expect(all).toMatch(
      /grant update \(practice_count, interval_days, next_review_at\) on public\.phrases to authenticated/,
    )
    expect(all).toMatch(
      /grant execute on function public\.record_practice\(uuid\) to authenticated/,
    )
    expect(all).toMatch(/phrases_interval_days_range check \(interval_days between 0 and 60\)/)
  })

  it('key stored examples by phrase id and revoke the id-keyed functions', () => {
    expect(all).toMatch(/primary key \(target_lang, phrase_id\)/)
    expect(all).toMatch(/revoke all on function public\.example_get\(text, text\)/)
    expect(all).toMatch(
      /grant execute on function public\.example_put\(text, text, jsonb\) to service_role/,
    )
  })

  it('add a checked best_match column with a column grant and an atomic raise', () => {
    expect(all).toMatch(/add column best_match smallint/)
    expect(all).toMatch(/phrases_best_match_range check \(best_match between 0 and 100\)/)
    expect(all).toMatch(/grant update \(best_match\) on public\.phrases to authenticated/)
    expect(all).toMatch(
      /grant execute on function public\.record_match\(uuid, smallint\) to authenticated/,
    )
  })

  it('allow the check kind in usage_daily and total it in usage_costs_today', () => {
    const file = files.find((f) => f.includes('usage_check_kind')) as string
    const sql = readFileSync(new URL(file, dir), 'utf8')
    expect(sql).toMatch(/kind in \('sentence', 'presign', 'example', 'check'\)/)
    expect(sql).toMatch(
      /'check', coalesce\(pg_catalog\.sum\(count\) filter \(where kind = 'check'\)/,
    )
    expect(Number(file.split('_')[0])).toBeGreaterThan(20261217000007)
  })
})
