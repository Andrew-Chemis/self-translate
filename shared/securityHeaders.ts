/**
 * Response headers for the app. One source for the Hono server (every response it serves), the
 * `vite preview` server the checks run against, the CSP meta tag injected into index.html at build
 * time and the `headers` route that scripts/add-headers-route.mjs puts in the Amplify manifest.
 */

/**
 * `connect-src` allows any https origin because the Gen 3 backend host is read at run time from
 * /api/config and is not known when the page is built (TODO(verify-gen3)). Transcribe streaming
 * is a wss URL on port 8443; CSP cannot wildcard the middle label, so any amazonaws.com host.
 */
const CSP_DIRECTIVES: Record<string, string> = {
  'default-src': "'self'",
  'script-src': "'self'",
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' data:",
  'media-src': "'self' data: blob:",
  'font-src': "'self'",
  'connect-src': "'self' https: wss://*.amazonaws.com:8443",
  'worker-src': "'self' blob:",
  'manifest-src': "'self'",
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'self'",
  'frame-ancestors': "'none'",
}

/** The meta tag form: browsers ignore `frame-ancestors` there. */
const META_UNSUPPORTED = new Set(['frame-ancestors'])

const join = (entries: [string, string][]) => entries.map(([k, v]) => `${k} ${v}`).join('; ')

export const CSP = join(Object.entries(CSP_DIRECTIVES))

export const CSP_META = join(
  Object.entries(CSP_DIRECTIVES).filter(([k]) => !META_UNSUPPORTED.has(k)),
)

/** A JSON answer needs no resources at all. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'"

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
}
