import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import type { BrowserContext } from 'playwright/test'

// These specs run against Vite alone. Match only same-origin discovery requests.
// Page routes for a specific scenario and requests to a real server take precedence.
export async function offlineDiscovery({ context }: { context: BrowserContext }) {
  // An anonymous session check is followed by a cookie refresh attempt.
  const anonymous = { status: 401, json: { error: { code: 'MANAGEMENT_UNAUTHENTICATED' } } }
  await context.route('/api/management/v1/session', route =>
    route.request().method() === 'GET' ? route.fulfill(anonymous) : route.fallback(),
  )
  await context.route('/api/management/v1/session/refresh', route =>
    route.request().method() === 'POST' ? route.fulfill(anonymous) : route.fallback(),
  )
  await context.route('/api/v1/environments', route =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { protocolVersion: PROTOCOL_VERSION, environments: [] } })
      : route.fallback(),
  )
}
