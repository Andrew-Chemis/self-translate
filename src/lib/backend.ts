import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import type { BackendConfig } from '../../shared/types.ts'

let client: BackendClient | undefined
let baseUrl = ''

async function resolveConfig(): Promise<BackendConfig> {
  const url = import.meta.env.AMPLIFY_BACKEND_URL ?? ''
  const publishableKey = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''
  // TODO(verify-gen3): whether `var download` writes these two at build time for a prebuilt deploy.
  if (url && publishableKey) return { url, publishableKey }
  // The build did not inline the values (the key only exists after the first deploy),
  // so read them from the server, which receives them as environment variables.
  const res = await fetch('/api/config')
  if (!res.ok) throw new Error('Could not load the app configuration.')
  return (await res.json()) as BackendConfig
}

export async function initBackend(): Promise<BackendClient> {
  if (client) return client
  const config = await resolveConfig()
  if (!config.url || !config.publishableKey) {
    throw new Error('The backend is not configured for this environment.')
  }
  baseUrl = config.url
  client = createClient(config.url, config.publishableKey)
  return client
}

export function backend(): BackendClient {
  if (!client) throw new Error('Backend not initialised.')
  return client
}

export function backendUrl(): string {
  return baseUrl
}
