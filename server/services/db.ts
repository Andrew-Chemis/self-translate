import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import type { Caps, ServerConfig } from '../config.ts'
import { ApiError, logProviderError } from '../errors.ts'
import type { PhraseResult } from '../../shared/types.ts'
import type { UsageDecision, UsageKind, UsageStore } from './usage.ts'

type Db = BackendClient

/** Status and error code only: a database message can quote the row that failed. */
function dbErrorSummary(res: { status?: number; error?: unknown }): Record<string, unknown> {
  const e = (res.error ?? {}) as { code?: unknown }
  return { status: res.status, code: typeof e.code === 'string' ? e.code : undefined }
}

export interface UserSession {
  userId: string
  insertPhrase(row: PhraseInsert): Promise<{ id: string; created_at: string } | null>
}

export interface PhraseInsert {
  target_lang: PhraseResult['target_lang']
  english: string
  natural_text: string
  literal_text: string
  gloss: PhraseResult['gloss']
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
        throw new ApiError('unauthorized', 401, 'Your session has expired. Please sign in again.')
      }
      return {
        userId: who.data,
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

/**
 * Server-only client signed with the runtime role's AWS credentials; it bypasses RLS.
 * TODO(verify-gen3): rpc() through the signed client is assumed to run consume_usage as service_role.
 */
export function createSqlUsageStore(config: ServerConfig): UsageStore {
  let admin: Db | undefined
  const getAdmin = () =>
    (admin ??= createClient(config.backendUrl, { awsCredentialsProvider: fromNodeProviderChain() }))

  const unavailable = () =>
    new ApiError(
      'internal',
      503,
      'Usage limits are temporarily unavailable. Please try again shortly.',
    )

  return {
    async check(
      owner: string | null,
      caps: Caps,
      consume: boolean,
      kind: UsageKind = 'sentence',
    ): Promise<UsageDecision> {
      try {
        const res = await getAdmin().rpc('consume_usage', {
          p_owner: owner,
          p_kind: kind,
          p_limit_user: caps.perUser,
          p_limit_total: caps.total,
          p_limit_anon: caps.anonymous,
          p_consume: consume,
        })
        if (res.error) throw res.error
        const d = res.data as { allowed: boolean; reason?: UsageDecision['reason'] }
        return { allowed: d.allowed, reason: d.reason }
      } catch (err) {
        logProviderError('usage', err)
        throw unavailable()
      }
    },

    async refund(owner: string | null, kind: UsageKind = 'sentence'): Promise<void> {
      try {
        const res = await getAdmin().rpc('refund_usage', { p_owner: owner, p_kind: kind })
        if (res.error) throw res.error
      } catch (err) {
        // A failed refund must not hide the original failure from the caller.
        logProviderError('usage-refund', err)
      }
    },

    async usedToday(owner: string | null, kind: UsageKind = 'sentence'): Promise<number> {
      try {
        const res = await getAdmin().rpc('usage_today', { p_owner: owner, p_kind: kind })
        if (res.error) throw res.error
        return typeof res.data === 'number' ? res.data : Number(res.data ?? 0)
      } catch (err) {
        logProviderError('usage', err)
        throw unavailable()
      }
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
