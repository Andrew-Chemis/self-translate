import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY come from `local run`, from the
// `.env` that `aws amplifygen3 var download` writes, or from the process environment.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    define: {
      'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(env.AMPLIFY_BACKEND_URL ?? ''),
      'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
        env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
      ),
    },
    server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
    build: { outDir: 'dist', sourcemap: false },
  }
})
