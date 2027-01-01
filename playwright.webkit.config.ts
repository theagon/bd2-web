import { defineConfig } from '@playwright/test'
import config from './playwright.config'

export default defineConfig({
  ...config,
  grep: /@webkit/,
  use: {
    browserName: 'webkit',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.WEBKIT_PATH },
  },
})
