import type { WorkboxPlugin } from 'workbox-core'
import { parseDeploymentConfig } from '../bootstrap/deploymentConfig'

export function deploymentCache(config: URL) {
  async function validConfig(response: Response) {
    if (response.status !== 200 || response.redirected) return false
    try {
      parseDeploymentConfig(await response.clone().json(), config.origin)
      return true
    } catch {
      return false
    }
  }

  // An earlier worker may already have stored a maintenance page under either key.
  const cachedResponseWillBeUsed: WorkboxPlugin['cachedResponseWillBeUsed'] = async ({ request, cachedResponse }) => {
    if (!cachedResponse || request.url.split('?')[0] !== config.href) return cachedResponse
    return (await validConfig(cachedResponse)) ? cachedResponse : undefined
  }
  const runtime: WorkboxPlugin = {
    cachedResponseWillBeUsed,
    // NetworkFirst must still return a bad online response to the page for a visible startup error.
    async cacheWillUpdate({ response }) {
      return (await validConfig(response)) ? response : null
    },
  }
  const precache: WorkboxPlugin = {
    cachedResponseWillBeUsed,
    // Fail installation before replacing a working shell. Keep Workbox's default checks for all other files.
    async fetchDidSucceed({ request, response }) {
      if (request.url === config.href && !(await validConfig(response))) throw Error('客户端部署配置无效')
      return response
    },
  }
  return { runtime, precache }
}
