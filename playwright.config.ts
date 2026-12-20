import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  use: {
    ...(process.env.CHROMIUM_PATH
      ? {launchOptions:{executablePath:process.env.CHROMIUM_PATH}}
      : {channel:'chrome'}),
    viewport:{width:800,height:600}
  },
})
