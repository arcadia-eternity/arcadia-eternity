import { PROTOCOL_VERSION, type ManagementCapabilities, type ServerInfo } from '@arcadia-eternity/protocol'
import { defineConfig, type UserConfig } from 'vite'
import base from './vite.config.ts'

const serverInfo: ServerInfo = {
  serverId: 'offline-playwright',
  bootId: 'offline-boot',
  authModes: ['guest'],
  protocolVersion: PROTOCOL_VERSION,
}

// Capabilities are public even when the caller has no management session.
const capabilities: ManagementCapabilities = {
  serverId: serverInfo.serverId,
  workspaceId: 'offline-workspace',
  supportedFeatures: [],
  isAdministrator: false,
  resourceRestrictions: [],
}

// Only the offline Playwright server runs without a backend. Serve discovery here
// so reloads cannot race browser interception. Scenario-specific page routes still win.
export default defineConfig(async (env): Promise<UserConfig> => {
  const config = await base(env)
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      {
        name: 'offline-discovery',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const path = req.url?.split('?')[0]
            const send = (status: number, body: unknown) => {
              res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
              res.end(JSON.stringify(body))
            }
            switch (`${req.method} ${path}`) {
              case 'GET /api/v1/server-info':
                return send(200, serverInfo)
              case 'GET /api/v1/environments':
                return send(200, { protocolVersion: PROTOCOL_VERSION, environments: [] })
              case 'GET /api/management/v1/capabilities':
                return send(200, capabilities)
              case 'GET /api/management/v1/session':
              case 'POST /api/management/v1/session/refresh':
              case 'POST /api/management/v1/session/account':
                return send(401, { error: { code: 'MANAGEMENT_UNAUTHENTICATED' } })
              default:
                return next()
            }
          })
        },
      },
    ],
  }
})
