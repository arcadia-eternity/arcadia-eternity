import { defineConfig } from 'playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  webServer: {
    ...(!Array.isArray(base.webServer) && base.webServer),
    command:
      (process.env.PLAYWRIGHT_SKIP_DEPENDENCY_BUILD === '1' ? '' : 'pnpm run build:deps && ') +
      'pnpm exec vite --config acceptance/vite.ts --host 127.0.0.1 --port ' +
      (process.env.PLAYWRIGHT_WEB_PORT ?? '4173') +
      ' --strictPort',
  },
  testDir: './acceptance',
  testMatch: 'expedition.spec.ts',
  outputDir: './test-results/expedition-long',
  timeout: 3600000,
  use: { ...base.use, actionTimeout: 20000, screenshot: 'only-on-failure' },
})
