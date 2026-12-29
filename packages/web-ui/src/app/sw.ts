/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { addPlugins, addRoute, createHandlerBoundToURL, precache, PrecacheFallbackPlugin } from 'workbox-precaching'
import { RangeRequestsPlugin } from 'workbox-range-requests'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'
import { deploymentCache } from './deploymentCache'

declare const self: ServiceWorkerGlobalScope

const scope = new URL(self.registration.scope)
const config = new URL('arcadia-client.json', scope)
const entries = self.__WB_MANIFEST
const web = entries.some(entry => typeof entry !== 'string' && entry.url === 'arcadia-client.json')
if (web) {
  const checks = deploymentCache(config)
  addPlugins([checks.precache])
  registerRoute(
    config.href,
    new NetworkFirst({
      cacheName: 'arcadia-config:' + scope.pathname,
      plugins: [checks.runtime, new PrecacheFallbackPlugin({ fallbackURL: config.href })],
    }),
  )
}
addPlugins([new RangeRequestsPlugin()])
// Register navigation before the precache route, which also matches / and /index.html.
precache(entries)
const offlinePage = createHandlerBoundToURL('index.html')
registerRoute(
  new NavigationRoute(
    async options => {
      if (web) {
        // Fetch the canonical shell without forwarding route parameters or caching a partial release.
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 5000)
        try {
          const response = await fetch(scope.href, { cache: 'no-store', redirect: 'error', signal: controller.signal })
          if (response.ok && response.headers.get('content-type')?.includes('text/html')) return response
        } catch {
          // Use the installed shell with its matching chunks when the site is unreachable.
        } finally {
          clearTimeout(timer)
        }
      }
      return offlinePage(options)
    },
    {
      allowlist: web
        ? [
            /^\/(?:lobby|settings|expedition|team-builder|storage|local-battle|local-battle-reports|dex|packages|environments|workshop|profile|servers|account|matchmaking|room|battle|management|creation|download)(?:[/?]|$)/,
            /^\/(?:index\.html)?(?:\?|$)/,
          ]
        : [/\/(?:index\.html)?(?:\?|$)/],
    },
  ),
)
addRoute({ cleanURLs: false, ignoreURLParametersMatching: [/^preview$/, /^mobile$/] })
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})
clientsClaim()
self.addEventListener('activate', event => {
  // Remove the previous manual cache only after the replacement installed successfully.
  event.waitUntil(
    caches
      .keys()
      .then(names =>
        Promise.all(
          names
            .filter(name => name.startsWith('arcadia-static:' + scope.pathname + ':'))
            .map(name => caches.delete(name)),
        ),
      ),
  )
})
