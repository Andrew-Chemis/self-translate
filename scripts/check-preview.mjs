#!/usr/bin/env node
// The gate between preview and production: signs in to a preview deployment as a throwaway learner,
// saves and reads a sentence, checks that a visitor cannot, and deletes the account through the app.
// It calls no paid service.
//   node scripts/check-preview.mjs <preview URL> [--local]
// --local runs it against `local run` and the dev server. There is no production form: it writes.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

const TIMEOUT_MS = 30_000
const SENTENCE = {
  target_lang: 'es',
  english: 'Preview check',
  natural_text: 'Prueba',
  literal_text: 'test',
  voice_id: 'Lucia',
  audio_mp3: 'AAAA',
}

/** Runs the checks in order and returns `{ name, ok, detail }` for each; stops at the first failure. */
export async function checkPreview({ base, email, password, fetchImpl = fetch }) {
  const results = []
  const call = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const res = await fetchImpl(url, {
      method,
      headers: { origin: base, 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) }
  }
  const step = (name, ok, res) => {
    results.push({ name, ok: Boolean(ok), detail: `HTTP ${res.status}` })
    return Boolean(ok)
  }

  let res = await call(`${base}/api/health`)
  if (!step('the server reaches its database', res.body?.backend === 'ok', res)) return results

  res = await call(`${base}/api/costs`)
  if (!step('the server reads its usage counters', res.status === 200, res)) return results

  res = await call(`${base}/api/config`)
  const url = res.body?.url?.replace(/\/$/, '')
  const apikey = res.body?.publishableKey
  if (!step('the app knows its backend', url && apikey, res)) return results

  res = await call(`${url}/rest/phrases?select=id`, { headers: { apikey } })
  if (!step('a visitor cannot read sentences', res.status === 401, res)) return results

  const signIn = () =>
    call(`${url}/auth/sign-in/email`, {
      method: 'POST',
      headers: { apikey },
      body: { email, password },
    })
  res = await signIn()
  if (!step('a learner signs in', res.status === 200, res)) return results
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
  res = await call(`${url}/auth/token`, { headers: { apikey, cookie } })
  const token = res.body?.token
  if (!step('the learner gets a token', token, res)) return results

  const authorization = `Bearer ${token}`
  const asLearner = { apikey, authorization, prefer: 'return=minimal' }
  res = await call(`${url}/rest/phrases`, { method: 'POST', headers: asLearner, body: SENTENCE })
  if (!step('the learner saves a sentence', res.status === 201, res)) return results

  res = await call(`${url}/rest/phrases?select=english`, { headers: asLearner })
  const rows = Array.isArray(res.body) ? res.body : []
  const own = rows.length === 1 && rows[0].english === SENTENCE.english
  if (!step('the learner reads back that sentence and no other', own, res)) return results

  res = await call(`${base}/api/account/delete`, {
    method: 'POST',
    headers: { authorization },
    body: { password },
  })
  if (!step('the learner deletes the account', res.status === 200, res)) return results

  res = await signIn()
  step('the deleted account cannot sign in', res.status === 401, res)
  return results
}

/** `backend user` for the preview environment, or for the local stack. */
export const userCommand = (local, verb, email) => [
  'amplifygen3',
  ...(local ? ['local', 'backend', 'user', verb] : ['backend', 'user', verb, '--env', 'preview']),
  '--email',
  email,
  ...(verb === 'create' ? ['--email-verified'] : ['--yes']),
]

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { local: { type: 'boolean', default: false } },
  })
  const [site] = positionals
  if (!site) {
    console.error('Usage: node scripts/check-preview.mjs <preview URL> [--local]')
    process.exit(2)
  }
  const email = `preview-check-${randomBytes(6).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  const aws = (verb, input) =>
    execFileSync('aws', userCommand(values.local, verb, email), {
      input,
      stdio: ['pipe', 'ignore', 'inherit'],
    })

  aws('create', password)
  let results = []
  try {
    results = await checkPreview({ base: site.replace(/\/$/, ''), email, password })
  } catch (err) {
    results.push({ name: 'the preview answers', ok: false, detail: String(err) })
  }
  for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name} (${r.detail})`)
  if (results.every((r) => r.ok)) return

  // The app may not have deleted the account, so this does; "not found" is fine here.
  try {
    aws('delete')
  } catch {
    console.error(`If it still exists, delete ${email} from the preview environment.`)
  }
  console.error('Preview check FAILED: production was not deployed.')
  process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
