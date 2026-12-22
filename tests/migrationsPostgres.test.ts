import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Applies every migration to a throwaway PostgreSQL cluster and runs the SQL in tests/db: rows
// saved under the old schema must survive the rebuild, and tests/db/backend.sql checks the new one.
// It skips when the PostgreSQL server binaries are not installed.
function binDir(): string | null {
  const roots = ['/usr/lib/postgresql', '/usr/local/pgsql', '/opt/homebrew/opt/postgresql@16']
  for (const root of roots) {
    if (existsSync(join(root, 'bin', 'initdb'))) return join(root, 'bin')
    if (!existsSync(root)) continue
    const versions = readdirSync(root).toSorted().toReversed()
    for (const v of versions)
      if (existsSync(join(root, v, 'bin', 'initdb'))) return join(root, v, 'bin')
  }
  return null
}

const bin = binDir()
const root = process.getuid?.() === 0
const dir = bin ? mkdtempSync(join(tmpdir(), 'st-pg-')) : ''
const port = String(50000 + Math.floor(Math.random() * 9000))

function run(cmd: string, args: string[], input?: string): string {
  const full = root ? ['-u', 'postgres', '--', cmd, ...args] : args
  return execFileSync(root ? 'runuser' : cmd, full, {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    ...(input === undefined ? {} : { input }),
  })
}

/**
 * A run that is killed (verify stops its other stages when one fails) never reaches `afterAll`,
 * and the server would outlive it. A detached watcher stops the cluster once this process is gone.
 */
function stopWhenOrphaned(): void {
  const pgCtl = join(bin ?? '', 'pg_ctl')
  const stop = [
    ...(root ? ['runuser', '-u', 'postgres', '--'] : []),
    pgCtl,
    '-D',
    join(dir, 'data'),
  ]
  spawn(
    'sh',
    [
      '-c',
      'while kill -0 "$0" 2>/dev/null; do sleep 1; done; "$@" -m immediate stop >/dev/null 2>&1; rm -rf "$DIR"',
      String(process.pid),
      ...stop,
    ],
    { detached: true, stdio: 'ignore', env: { ...process.env, DIR: dir } },
  ).unref()
}

const psql = (input: string) =>
  run(
    join(bin ?? '', 'psql'),
    ['-h', dir, '-p', port, '-U', 'postgres', '-d', 't', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
    input,
  )

describe.skipIf(!bin)('migrations on PostgreSQL', () => {
  beforeAll(() => {
    chmodSync(dir, 0o777)
    run(join(bin ?? '', 'initdb'), [
      '-D',
      join(dir, 'data'),
      '-U',
      'postgres',
      '-E',
      'UTF8',
      '--locale=C.UTF-8',
    ])
    run(join(bin ?? '', 'pg_ctl'), [
      '-D',
      join(dir, 'data'),
      '-o',
      `-p ${port} -k ${dir}`,
      '-w',
      '-l',
      join(dir, 'log'),
      'start',
    ])
    stopWhenOrphaned()
    run(join(bin ?? '', 'psql'), [
      '-h',
      dir,
      '-p',
      port,
      '-U',
      'postgres',
      '-q',
      '-c',
      'create database t',
    ])
    psql(readFileSync(new URL('./db/stub.sql', import.meta.url), 'utf8'))
    const migrations = new URL('../migrations/', import.meta.url)
    for (const f of readdirSync(migrations).toSorted()) {
      if (f.endsWith('_rebuild_backend.sql'))
        psql(readFileSync(new URL('./db/before_rebuild.sql', import.meta.url), 'utf8'))
      psql(readFileSync(new URL(f, migrations), 'utf8'))
    }
  }, 120_000)

  afterAll(() => {
    try {
      run(join(bin ?? '', 'pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('keeps the rows of the old schema, and each learner to their own rows in the new one', () => {
    const script = readFileSync(new URL('./db/backend.sql', import.meta.url), 'utf8')
    expect(psql(script)).toBeDefined()
  })
})
