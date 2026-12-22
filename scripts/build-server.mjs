// Bundles the Hono server into a single JavaScript file. The Amplify adapter traces
// JavaScript only, so the TypeScript sources are compiled here and the bundle is its entrypoint.
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'

/** Short SHA of what is being built: CI's variable first, then git; `unknown` when neither answers. */
function commit() {
  const fromEnv = process.env.GIT_COMMIT || process.env.AWS_COMMIT_ID
  if (fromEnv) return fromEnv.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'unknown'
  }
}

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'build/server/index.mjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: false,
  define: { BUILD_COMMIT: JSON.stringify(commit()) },
  logLevel: 'info',
  // Some AWS SDK dependencies are CommonJS and call require().
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
})
