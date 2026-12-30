import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// What the files say. What they do is tested on PostgreSQL in migrationsPostgres.test.ts.
const dir = new URL('../migrations/', import.meta.url)
const files = readdirSync(dir).toSorted()
const rebuild = files.findIndex((f) => f.endsWith('_rebuild_backend.sql'))
/** The rebuild and everything after it: the schema that is in use. */
const current = files.slice(rebuild).map((f) => readFileSync(new URL(f, dir), 'utf8'))
const sql = current.join('\n').replace(/--.*$/gm, '')

describe('migrations', () => {
  it('are named and ordered the way a deploy accepts', () => {
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/)
    const stamps = files.map((f) => f.split('_')[0])
    expect(new Set(stamps).size).toBe(stamps.length)
    expect(rebuild).toBe(16)
  })

  it('give every table row level security, and a grant to the role that uses it', () => {
    const tables = [...sql.matchAll(/create table public\.(\w+)/g)].map((m) => m[1])
    expect(tables).toHaveLength(8)
    for (const t of tables) {
      expect(sql).toContain(`alter table public.${t} enable row level security`)
      expect(sql).toMatch(
        new RegExp(`grant [^;]+ on public\\.${t} to (authenticated|service_role);`),
      )
    }
  })

  it('open nothing up: no security definer, no blanket policy, no grant to visitors', () => {
    expect(sql).not.toMatch(/security definer/i)
    expect(sql).not.toMatch(/using \(true\)/i)
    expect(sql).not.toMatch(/to [^;]*\banon\b/)
    for (const policy of sql.match(/create policy[^;]+;/g) ?? [])
      expect(policy).toContain('(select auth.uid()) = owner_id')
  })

  it('fix the search path of every function and take it away from everyone first', () => {
    for (const def of sql.split(/create (?:or replace )?function /).slice(1)) {
      const name = /^public\.(\w+)/.exec(def)?.[1] ?? ''
      expect(def, name).toMatch(/set search_path = ''/)
      expect(sql).toContain(`revoke all on function public.${name}(`)
    }
  })
})
