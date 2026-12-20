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
    expect(tables.toSorted()).toEqual([
      'attempts',
      'daily_sessions',
      'example_phrases',
      'learner_parts',
      'parts',
      'phrase_parts',
      'phrases',
      'proofs',
      'usage_daily',
    ])
    for (const table of tables) {
      expect(all).toContain(`alter table public.${table} enable row level security`)
    }
  })

  it('widen every language check to Italian in a new migration and leave the old ones alone', () => {
    const italian = readFileSync(new URL('20261220000001_add_italian.sql', dir), 'utf8')
    for (const table of ['phrases', 'example_phrases', 'parts', 'attempts', 'proofs'])
      expect(italian).toMatch(new RegExp(`alter table public\\.${table} drop constraint`))
    expect(italian.match(/in \('ja', 'es', 'it'\)/g)).toHaveLength(5)
    expect(files.at(-1)).toBe('20261220000001_add_italian.sql')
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

  describe('learning companion', () => {
    const file = files.find((f) => f.includes('learning_companion')) as string
    const sql = readFileSync(new URL(file, dir), 'utf8')

    it('comes after the latest earlier migration', () => {
      expect(Number(file.split('_')[0])).toBeGreaterThan(20261218000001)
    })

    it('keeps the part catalog readable by all and writable only through the narrow function', () => {
      expect(sql).toMatch(
        /create policy "parts_select_all" on public\.parts\s+for select to anon, authenticated/,
      )
      expect(sql).toMatch(/grant select on public\.parts to anon, authenticated/)
      expect(sql).not.toMatch(
        /grant [^;]*(insert|update|delete)[^;]* on public\.parts to (anon|authenticated)/,
      )
      expect(sql).not.toMatch(/grant [^;]*(insert|update|delete)[^;]* on public\.phrase_parts to/)
      expect(sql).toMatch(
        /constraint parts_id_shape check \(id = lang \|\| ':' \|\| left\(kind, 1\) \|\| ':' \|\| surface\)/,
      )
      expect(sql).toMatch(/on conflict \(id\) do nothing/)
      expect(sql).toMatch(/where id = p_phrase_id and owner_id = auth\.uid\(\)/)
      expect(sql).toMatch(
        /grant execute on function public\.register_phrase_parts\(uuid, jsonb\) to authenticated/,
      )
    })

    it('scopes every per-learner table to its owner and stores no audio', () => {
      for (const table of ['learner_parts', 'attempts', 'daily_sessions', 'proofs']) {
        expect(sql).toMatch(
          new RegExp(
            `create policy "${table}_select_own" on public\\.${table}\\s+for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = owner_id\\)`,
          ),
        )
      }
      const proofs = /create table public\.proofs \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? ''
      expect(proofs).not.toMatch(/audio|mp3|blob|bytea/i)
      expect(proofs).toMatch(/retest_at timestamptz not null/)
    })

    it('limits what the client can update on the review state', () => {
      expect(sql).toMatch(
        /grant update \(stability, difficulty, due_at, reps, lapses, state, learning_steps, scheduled_days, last_review_at\)\s+on public\.learner_parts to authenticated/,
      )
      expect(sql).toMatch(/state smallint not null default 0 check \(state between 0 and 3\)/)
      expect(sql).toMatch(/mode in \('full', 'drill', 'review', 'proof'\)/)
    })

    it('adds the proof usage kind and totals it', () => {
      expect(sql).toMatch(/kind in \('sentence', 'presign', 'example', 'check', 'proof'\)/)
      expect(sql).toMatch(
        /'proof', coalesce\(pg_catalog\.sum\(count\) filter \(where kind = 'proof'\)/,
      )
    })
  })

  it('saves part states and daily sessions through invoker functions, not a key-column upsert', () => {
    for (const fn of [
      'save_part_states\\(jsonb\\)',
      'save_daily_session\\(date, integer, integer, integer, boolean\\)',
    ]) {
      expect(all).toMatch(new RegExp(`grant execute on function public\\.${fn} to authenticated`))
    }
    const defs = all.split(/create (?:or replace )?function /)
    for (const name of ['save_part_states', 'save_daily_session']) {
      const def = defs.find((d) => d.startsWith(`public.${name}(`)) ?? ''
      expect(def, name).not.toMatch(/security definer/)
      expect(def, name).not.toMatch(/set (part_id|owner_id|day) =/)
    }
  })

  it('keeps client text out of the shared parts catalog', () => {
    const def =
      all
        .split(/create (?:or replace )?function /)
        .find((d) => d.startsWith('public.register_phrase_parts(')) ?? ''
    expect(def).toMatch(/insert into public\.parts \(id, lang, kind, surface\)/)
  })
})
