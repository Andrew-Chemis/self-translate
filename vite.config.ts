import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { stampServiceWorker } from './scripts/stamp-sw.mjs'
import { CSP_META, SECURITY_HEADERS } from './shared/securityHeaders.ts'

/** Builds only: the dev server needs inline scripts for hot reload, which the policy forbids. */
const cspMeta = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META },
      injectTo: 'head-prepend',
    },
  ],
})

/** After the bundle is written, names the worker's cache after the build's content. */
const stampSw = (): Plugin => ({
  name: 'stamp-sw',
  apply: 'build',
  closeBundle: { order: 'post', handler: () => void stampServiceWorker('dist') },
})

// AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY come from `local run`, from the
// `.env` that `aws amplifygen3 var download` writes, or from the process environment.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), cspMeta(), stampSw()],
    define: {
      'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(env.AMPLIFY_BACKEND_URL ?? ''),
      'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
        env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
      ),
    },
    preview: { headers: { ...SECURITY_HEADERS } },
    server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
    build: { outDir: 'dist', sourcemap: false },
  }
})
