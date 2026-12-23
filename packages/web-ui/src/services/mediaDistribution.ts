type Route = 'bundled' | 'bundled-preload' | 'remote' | 'remote-preload' | 'excluded'

export interface MediaDistribution {
  routes?: Record<string, Route>
  preloadArchives?: string[]
  indexDigest?: string
  unlisted?: 'excluded' | 'remote' | 'remote-preload'
  staticRenderer?: boolean
  workers?: number
  autoRetry?: boolean
}

export const distribution: MediaDistribution = import.meta.env.VITE_MEDIA_DISTRIBUTION ?? {}

export function mediaRoute(url: string, digest?: string): Route {
  const route = digest && distribution.routes?.[digest]
  if (route) return route
  if (!distribution.unlisted) return 'remote-preload'
  // Package-local files remain readable even in a distribution with no external network.
  if (!/^https?:/.test(url) || new URL(url).origin === location.origin) return 'remote'
  return distribution.unlisted
}

export function archiveUrl(name: string) {
  return new URL(import.meta.env.BASE_URL + 'media/' + name, document.baseURI).href
}
