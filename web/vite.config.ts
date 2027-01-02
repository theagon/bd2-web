import { defineConfig } from 'vite'

const page = (file: string) => new URL(file, import.meta.url).pathname
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
const bd1 = env?.BD1_URL || 'http://127.0.0.1:5174'
const treasures = env?.TREASURES_URL || 'http://127.0.0.1:5175'
const creeping = env?.CREEPING_URL || 'http://127.0.0.1:5176'

export default defineConfig({
  base: './',
  // The Docker image holds verified assets outside the read-only source mount.
  publicDir: '../public',
  build: {
    rollupOptions: {
      output: {
        // Vite rewrites the preview image, but keeps the download anchor literal.
        assetFileNames: (asset) =>
          asset.names.includes('bd2-wallpaper.jpg')
            ? 'media/[name][extname]'
            : 'assets/[name]-[hash][extname]',
      },
      input: {
        main: page('index.html'),
        highScores: page('high-scores.html'),
        about: page('about.html'),
        stats: page('stats.html'),
        wallpaper: page('wallpaper.html'),
        players: page('players.html'),
        screenshots: page('screenshots.html'),
      },
    },
  },
  server: {
    proxy: {
      '/api': env?.SCORES_URL || 'http://127.0.0.1:8081',
      '/bd1': { target: bd1 },
      '/treasures': { target: treasures },
      '/creeping': { target: creeping },
    },
    // Docker Desktop may not forward native file events from Windows.
    watch: { usePolling: true, interval: 250, ignored: ['**/web/public/**', '**/web/dist/**'] },
    fs: {
      deny: ['**/bd2-web-original/**', '**/.git/**', '**/.env*', '**/*.{crt,pem,key}', '**/web/dist/**'],
    },
  },
})
