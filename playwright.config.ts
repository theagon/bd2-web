import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  ...(process.env.CI ? {
    workers: 2,
    retries: 1,
    reporter: [['list'], ['html', { open: 'never' }], ['github']] as import('@playwright/test').ReporterDescription[],
  } : {}),
  use: {
    screenshot: 'only-on-failure',
    ...(process.env.CHROMIUM_PATH
      ? {launchOptions:{executablePath:process.env.CHROMIUM_PATH}}
      : {channel:'chrome'}),
    viewport:{width:800,height:600}
  },
})
