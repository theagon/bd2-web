import { defineConfig } from 'vite'

const page = (file: string) => new URL(file, import.meta.url).pathname

export default defineConfig({
  base: './',
  // The Docker image holds verified assets outside the read-only source mount.
  publicDir: '../public',
  build: {
    rollupOptions: {
      input: {
        main: page('index.html'),
        highScores: page('high-scores.html'),
        about: page('about.html'),
        wallpaper: page('wallpaper.html'),
        players: page('players.html'),
        screenshots: page('screenshots.html'),
      },
    },
  },
  server: {
    // Docker Desktop may not forward native file events from Windows.
    watch: { usePolling: true, interval: 250, ignored: ['**/web/public/**', '**/web/dist/**'] },
    fs: {
      deny: ['**/bd2-web-original/**', '**/.git/**', '**/.env*', '**/*.{crt,pem,key}', '**/web/public/**', '**/web/dist/**'],
    },
  },
})
