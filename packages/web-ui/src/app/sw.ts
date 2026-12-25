/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { addPlugins, createHandlerBoundToURL, precacheAndRoute, PrecacheFallbackPlugin } from 'workbox-precaching'
import { RangeRequestsPlugin } from 'workbox-range-requests'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

const scope = new URL(self.registration.scope)
const config = new URL('arcadia-client.json', scope)
const entries = self.__WB_MANIFEST
const web = entries.some(entry => typeof entry !== 'string' && entry.url === 'arcadia-client.json')
if (web) {
  registerRoute(
    config.href,
    new NetworkFirst({
      cacheName: 'arcadia-config:' + scope.pathname,
      plugins: [new PrecacheFallbackPlugin({ fallbackURL: config.href })],
    }),
  )
}
addPlugins([new RangeRequestsPlugin()])
precacheAndRoute(entries, { cleanURLs: false, ignoreURLParametersMatching: [/^preview$/, /^mobile$/] })
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    allowlist: web
      ? [
          /^\/(?:lobby|settings|expedition|team-builder|storage|local-battle|local-battle-reports|dex|packages|environments|workshop|profile|servers|account|matchmaking|room|battle|management|creation|download)(?:[/?]|$)/,
          /^\/(?:index\.html)?(?:\?|$)/,
        ]
      : [/\/(?:index\.html)?(?:\?|$)/],
  }),
)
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
