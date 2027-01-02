import { defineConfig } from 'vite'

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env

export default defineConfig(({ command }) => ({
  base: command === 'serve' ? (env?.BD1_BASE || './') : './',
  server: {
    watch: { usePolling: true, interval: 250, ignored: ['**/web/public/**', '**/web/dist/**'] },
  },
}))
