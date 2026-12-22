// Adds a `headers` route to the Amplify deployment manifest so the static files carry the security
// headers too (the Hono server sets them on /api itself). Runs after the adapter in `package` and
// in amplify.jsonc `deploy.build`. The `headers` route target comes from the manifest JSON schema
// shipped in @aws-amplifygen3/adapter-nodejs; how the platform applies it is unverified.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SECURITY_HEADERS } from '../shared/securityHeaders.ts'

const FILE = '.amplify/deployment-manifest.json'

/** The manifest with one header-only route first; running it twice changes nothing. */
export function withHeadersRoute(manifest) {
  const routes = manifest.routes.filter((r) => r.target?.kind !== 'headers')
  const route = { source: '^/.*$', target: { kind: 'headers' }, headers: { ...SECURITY_HEADERS } }
  return { ...manifest, routes: [route, ...routes] }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = JSON.parse(readFileSync(FILE, 'utf8'))
  writeFileSync(FILE, JSON.stringify(withHeadersRoute(manifest), null, 2) + '\n')
  console.log(`added the security headers route to ${FILE}`)
}
