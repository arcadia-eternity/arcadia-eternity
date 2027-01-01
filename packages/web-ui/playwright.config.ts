import { defineConfig, devices } from 'playwright/test'

const onlineMode = process.env.PLAYWRIGHT_ONLINE === '1'
const onlineP2PTransport = process.env.PLAYWRIGHT_P2P_TRANSPORT
const dependenciesBuilt = process.env.PLAYWRIGHT_SKIP_DEPENDENCY_BUILD === '1'
const onlineServerPort = 8112
const webPort = Number(process.env.PLAYWRIGHT_WEB_PORT ?? (onlineMode ? 4175 : 4173))
if (!Number.isInteger(webPort) || webPort < 1 || webPort > 65535) throw new Error('Invalid PLAYWRIGHT_WEB_PORT')
const loopbackHost = '127.0.0.1'
const webOrigin = `http://${loopbackHost}:${webPort}`
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? webOrigin

function withDependencies(build: string, start: string) {
  return dependenciesBuilt ? start : `${build} && ${start}`
}

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/baseline',
  timeout: 30_000,
  workers: 1,
  retries: onlineMode ? 1 : 0,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  reporter: [['line']],
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
          ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } }
          : {}),
        ...(process.env.PLAYWRIGHT_CHROME_CHANNEL === 'chrome' ? { channel: 'chrome' as const } : {}),
      },
    },
  ],
  webServer: onlineMode
    ? [
        {
          command: withDependencies(
            'pnpm --filter @arcadia-eternity/server... run build',
            `pnpm --workspace-root cli server --headless --port ${onlineServerPort} --cors-origin ${webOrigin}`,
          ),
          url: `http://${loopbackHost}:${onlineServerPort}/health`,
          reuseExistingServer: !process.env.CI,
          stdout: 'ignore',
          stderr: 'pipe',
          timeout: 180_000,
        },
        {
          command: withDependencies(
            'pnpm --filter @arcadia-eternity/web-ui run build:deps',
            `pnpm exec cross-env VITE_BACKEND_ORIGIN=http://${loopbackHost}:${onlineServerPort}${
              onlineP2PTransport ? ` VITE_P2P_TRANSPORT=${onlineP2PTransport}` : ''
            } pnpm --filter @arcadia-eternity/web-ui exec vite --bypass-lock --host ${loopbackHost} --port ${webPort} --strictPort`,
          ),
          url: webOrigin,
          reuseExistingServer: !process.env.CI,
          stdout: 'ignore',
          stderr: 'pipe',
          timeout: 180_000,
        },
      ]
    : {
        command: withDependencies(
          'pnpm --filter "@arcadia-eternity/web-ui^..." --filter "@arcadia-eternity/server..." run build',
          `pnpm --filter @arcadia-eternity/web-ui exec vite --config vite.offline.config.ts --host ${loopbackHost} --port ${webPort} --strictPort`,
        ),
        url: webOrigin,
        reuseExistingServer: !process.env.CI,
        stdout: 'ignore',
        stderr: 'pipe',
        timeout: 120_000,
      },
})
