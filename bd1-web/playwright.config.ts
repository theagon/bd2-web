import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: {
    screenshot: 'only-on-failure',
    ...(process.env.CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }
      : { channel: 'chrome' }),
    viewport: { width: 800, height: 600 },
    baseURL: 'http://127.0.0.1:5180',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5180 --strictPort',
    url: 'http://127.0.0.1:5180/game/world.json',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
})
