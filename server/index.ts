import { serve } from '@hono/node-server'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import {
  createBackendPing,
  createSqlExampleStore,
  createSqlUsageStore,
  createUserDbFactory,
} from './services/db.ts'
import { createAccounts } from './services/account.ts'
import { createPolly, speak } from './services/speak.ts'
import { checkMeaning } from './services/check.ts'
import { meaningOf } from './services/meaning.ts'
import { proofTurn } from './services/proof.ts'
import { createBedrockClient, translate } from './services/translate.ts'
import { presignTranscribeUrl } from './services/transcribeUrl.ts'

const config = loadConfig()
const bedrock = createBedrockClient(config.modelId)
const polly = createPolly(config.region)
const credentials = fromNodeProviderChain()

const app = createApp({
  config,
  translate: (english, lang) => translate(bedrock, config.modelId, english, lang),
  check: (english, transcript, lang) =>
    checkMeaning(bedrock, config.modelId, english, transcript, lang),
  proofTurn: (input) => proofTurn(bedrock, config.modelId, input),
  speak: (text, lang) => speak(polly, text, lang),
  meaning: (text, lang) => meaningOf(bedrock, config.modelId, text, lang),
  presignTranscribe: (languageCode) =>
    presignTranscribeUrl({
      region: config.region,
      credentials,
      expiresInSeconds: config.presignExpirySeconds,
      languageCode,
    }),
  usage: createSqlUsageStore(config),
  examples: createSqlExampleStore(config),
  users: createUserDbFactory(config),
  accounts: createAccounts(config),
  pingBackend: createBackendPing(config),
})

const port = Number(process.env.PORT ?? 8787)
const hostname = process.env.HOST ?? '127.0.0.1'

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`[server] listening on ${info.address}:${info.port}`)
})
