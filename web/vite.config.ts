import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { fs: { deny: ['**/bd2-web-original/**', '**/.git/**', '**/.env*', '**/*.{crt,pem}'] } },
})
