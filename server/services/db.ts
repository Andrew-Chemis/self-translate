import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import type { Caps, ServerConfig } from '../config.ts'
import { ApiError, logProviderError } from '../errors.ts'
import type { LangCode } from '../../shared/languages.ts'
import type { PhraseResult } from '../../shared/types.ts'
import type { UsageDecision, UsageKind, UsageStore } from './usage.ts'

type Db = BackendClient

/** Status and error code only: a database message can quote the row that failed. */
function dbErrorSummary(res: { status?: number; error?: unknown }): Record<string, unknown> {
  const e = (res.error ?? {}) as { code?: unknown }
  return { status: res.status, code: typeof e.code === 'string' ? e.code : undefined }
}

/** A backend that is asleep, unreachable (status 0) or failing, as opposed to one that said no. */
const isOutage = (status: number | undefined): boolean =>
  status !== undefined && (status === 0 || status >= 500)

export interface UserSession {
  userId: string
  /** Saved phrases this user owns. */
  countPhrases(): Promise<number>
  insertPhrase(row: PhraseInsert): Promise<{ id: string; created_at: string } | null>
}

export interface PhraseInsert {
  target_lang: PhraseResult['target_lang']
  english: string
  natural_text: string
  literal_text: string
  gloss: PhraseResult['gloss']
  timings: PhraseResult['timings']
  voice_id: string
  audio_mp3: string
}

/** Acts as the signed-in user by forwarding their JWT, so RLS decides what they may do. */
export interface UserDbFactory {
  open(jwt: string): Promise<UserSession>
}

export function createUserDbFactory(config: ServerConfig): UserDbFactory {
  return {
    async open(jwt: string): Promise<UserSession> {
      const db: Db = createClient(config.backendUrl, config.publishableKey, {
        webTokenProvider: () => jwt,
      })
      // whoami() returns auth.uid(); an invalid or expired token fails here with 401.
      // TODO(verify-gen3): the error status shape for a refused bearer token is untested against a deployed backend.
      const who = await db.rpc('whoami')
      if (who.error || typeof who.data !== 'string' || who.data === '') {
        if (who.error) console.error('[db] whoami failed', JSON.stringify(dbErrorSummary(who)))
        if (who.error && isOutage(who.status)) {
          throw new ApiError(
            'internal',
            503,
            'Your account could not be reached. Please try again in a moment.',
          )
        }
        throw new ApiError('unauthorized', 401, 'Your session has expired. Please sign in again.')
      }
      return {
        userId: who.data,
        async countPhrases() {
          const res = await db.from('phrases').select('id', { count: 'exact', head: true })
          if (res.error) {
            console.error('[db] count failed', JSON.stringify(dbErrorSummary(res)))
            throw new Error('phrase count failed')
          }
          return res.count ?? 0
        },
        async insertPhrase(row) {
          const res = await db.from('phrases').insert(row).select('id, created_at').single()
          if (res.error) {
            console.error('[db] insert failed', JSON.stringify(dbErrorSummary(res)))
            return null
          }
          return res.data as { id: string; created_at: string }
        },
      }
    },
  }
}

const admins = new WeakMap<ServerConfig, Db>()

/**
 * Server-only client signed with the runtime role's AWS credentials; it bypasses RLS, and both
 * stores share one per config.
 * TODO(verify-gen3): rpc() through the signed client is assumed to run consume_usage as service_role.
 */
function adminClient(config: ServerConfig): Db {
  let admin = admins.get(config)
  if (!admin) {
    admin = createClient(config.backendUrl, { awsCredentialsProvider: fromNodeProviderChain() })
    admins.set(config, admin)
  }
  return admin
}

const unavailable = () =>
  new ApiError(
    'internal',
    503,
    'Usage limits are temporarily unavailable. Please try again shortly.',
  )

/**
 * Calls a database function as the admin client. A failure is logged under `label`, then either
 * thrown as the 503 or swallowed, which returns undefined.
 */
async function rpc(
  config: ServerConfig,
  name: string,
  args: Record<string, unknown> | undefined,
  opts: { label: string; onError: 'throw' | 'swallow' },
): Promise<unknown> {
  try {
    const res = await adminClient(config).rpc(name, args)
    if (res.error) throw res.error
    return res.data
  } catch (err) {
    logProviderError(opts.label, err)
    if (opts.onError === 'throw') throw unavailable()
    return undefined
  }
}

export function createSqlUsageStore(config: ServerConfig): UsageStore {
  return {
    async check(
      owner: string | null,
      caps: Caps,
      consume: boolean,
      kind: UsageKind = 'sentence',
    ): Promise<UsageDecision> {
      const d = (await rpc(
        config,
        'consume_usage',
        {
          p_owner: owner,
          p_kind: kind,
          p_limit_user: caps.perUser,
          p_limit_total: caps.total,
          p_limit_anon: caps.anonymous,
          p_consume: consume,
        },
        { label: 'usage', onError: 'throw' },
      )) as { allowed: boolean; reason?: UsageDecision['reason'] }
      return { allowed: d.allowed, reason: d.reason }
    },

    async refund(owner: string | null, kind: UsageKind = 'sentence'): Promise<void> {
      // A failed refund must not hide the original failure from the caller.
      await rpc(
        config,
        'refund_usage',
        { p_owner: owner, p_kind: kind },
        { label: 'usage-refund', onError: 'swallow' },
      )
    },

    async totalsToday(): Promise<Record<UsageKind, number>> {
      const data = await rpc(config, 'usage_costs_today', undefined, {
        label: 'usage',
        onError: 'throw',
      })
      const d = (data ?? {}) as Partial<Record<UsageKind, number>>
      return {
        sentence: d.sentence ?? 0,
        presign: d.presign ?? 0,
        example: d.example ?? 0,
        check: d.check ?? 0,
        proof: d.proof ?? 0,
      }
    },

    async usedToday(owner: string | null, kind: UsageKind = 'sentence'): Promise<number> {
      const data = await rpc(
        config,
        'usage_today',
        { p_owner: owner, p_kind: kind },
        { label: 'usage', onError: 'throw' },
      )
      return typeof data === 'number' ? data : Number(data ?? 0)
    },
  }
}

/** Generated example phrases, readable and writable only through the server. */
export interface ExampleStore {
  get(lang: LangCode, phraseId: string): Promise<PhraseResult | null>
  put(lang: LangCode, phraseId: string, result: PhraseResult): Promise<void>
}

export class InMemoryExampleStore implements ExampleStore {
  private readonly rows = new Map<string, PhraseResult>()
  async get(lang: LangCode, phraseId: string) {
    return this.rows.get(`${lang}:${phraseId}`) ?? null
  }
  async put(lang: LangCode, phraseId: string, result: PhraseResult) {
    this.rows.set(`${lang}:${phraseId}`, result)
  }
}

/**
 * TODO(verify-gen3): example_get, example_put and usage_costs_today go through rpc() on the signed
 * client and are assumed to run as service_role, like consume_usage.
 *
 * A storage failure is logged and treated as a miss or a skipped write, never as a user error. */
export function createSqlExampleStore(config: ServerConfig): ExampleStore {
  return {
    async get(lang, phraseId) {
      const data = await rpc(
        config,
        'example_get',
        { p_lang: lang, p_phrase_id: phraseId },
        { label: 'example-get', onError: 'swallow' },
      )
      return data ? (data as PhraseResult) : null
    },
    async put(lang, phraseId, result) {
      await rpc(
        config,
        'example_put',
        { p_lang: lang, p_phrase_id: phraseId, p_result: result },
        { label: 'example-put', onError: 'swallow' },
      )
    },
  }
}

export type BackendStatus = 'ok' | 'down' | 'unconfigured'

/**
 * Touches the backend so the keep-alive counts as use (the free plan pauses an unused
 * backend after 7 days). TODO(verify-gen3): `/health` on the backend URL comes from the
 * Tokarev article, which says the CLI checks it; the docs do not list it.
 */
export function createBackendPing(config: ServerConfig): () => Promise<BackendStatus> {
  return async () => {
    if (!config.backendUrl) return 'unconfigured'
    try {
      const res = await fetch(`${config.backendUrl.replace(/\/$/, '')}/health`, {
        signal: AbortSignal.timeout(8000),
      })
      return res.ok ? 'ok' : 'down'
    } catch {
      return 'down'
    }
  }
}
