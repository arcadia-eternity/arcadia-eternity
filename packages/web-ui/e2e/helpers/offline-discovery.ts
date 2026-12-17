import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import type { BrowserContext } from 'playwright/test'

// These specs run against Vite alone. Match only same-origin discovery GETs.
// Page routes for a specific scenario and requests to a real server take precedence.
export async function offlineDiscovery({ context }: { context: BrowserContext }) {
  await context.route('/api/management/v1/session', route =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 401, json: { error: { code: 'MANAGEMENT_UNAUTHENTICATED' } } })
      : route.fallback(),
  )
  await context.route('/api/v1/environments', route =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { protocolVersion: PROTOCOL_VERSION, environments: [] } })
      : route.fallback(),
  )
}
