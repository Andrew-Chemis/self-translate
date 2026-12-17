// Starts `vite preview` on a free port for the screenshot suite and `pnpm grade`.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))

/** A free port, so a leftover preview server or a parallel run cannot collide. */
export const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, 'localhost', () => {
      const { port } = probe.address()
      probe.close(() => resolve(String(port)))
    })
  })

/** Serves dist/ and resolves once it answers. `stop()` is idempotent and also runs on exit. */
export async function startPreview(port) {
  const child = spawn(
    process.execPath,
    [
      `${root}node_modules/vite/bin/vite.js`,
      'preview',
      '--port',
      port,
      '--strictPort',
      '--host',
      'localhost',
    ],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
  )
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    child.kill('SIGTERM')
  }
  process.on('exit', stop)
  const base = `http://localhost:${port}`
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return { base, stop }
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  stop()
  throw new Error('vite preview did not start')
}
