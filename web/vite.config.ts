import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // The Docker image holds verified assets outside the read-only source mount.
  publicDir: '../public',
  server: {
    // Docker Desktop may not forward native file events from Windows.
    watch: { usePolling: true, interval: 250, ignored: ['**/web/public/**', '**/web/dist/**'] },
    fs: {
      deny: ['**/bd2-web-original/**', '**/.git/**', '**/.env*', '**/*.{crt,pem,key}', '**/web/public/**', '**/web/dist/**'],
    },
  },
})
