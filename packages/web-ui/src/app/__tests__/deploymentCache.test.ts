import { afterEach, expect, it, vi } from 'vitest'
import { PrecacheController, PrecacheFallbackPlugin } from 'workbox-precaching'
import { NetworkFirst } from 'workbox-strategies'
import { deploymentCache } from '../deploymentCache'

const config = new URL('https://game.test/arcadia-client.json')
const initial = { schemaVersion: 1, backendOrigin: '/' }
const selected = { schemaVersion: 1, backendOrigin: 'https://server.test', autoConnect: false }

class WorkerEvent extends Event {
  waitUntil() {}
}

// Run the actual Workbox install, network and fallback strategies against isolated storage.
function worker() {
  const entries = new Map<string, Response>()
  const key = (name: string, request: Request | string) =>
    name + ':' + (typeof request === 'string' ? request : request.url)
  const open = (name: string) => ({
    match: async (request: Request | string) => entries.get(key(name, request))?.clone(),
    put: async (request: Request | string, response: Response) => entries.set(key(name, request), response.clone()),
  })
  vi.stubGlobal('ExtendableEvent', WorkerEvent)
  vi.stubGlobal('FetchEvent', WorkerEvent)
  vi.stubGlobal('__WB_DISABLE_DEV_LOGS', true)
  vi.stubGlobal('caches', {
    open,
    match: (request: Request, { cacheName }: { cacheName: string }) => open(cacheName).match(request),
  })
  const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('offline'))
  vi.stubGlobal('fetch', fetch)
  const checks = deploymentCache(config)
  const precacheController = new PrecacheController({ plugins: [checks.precache] })
  precacheController.addToCacheList([{ url: config.href, revision: 'test' }])
  const runtime = new NetworkFirst({
    cacheName: 'runtime',
    plugins: [checks.runtime, new PrecacheFallbackPlugin({ fallbackURL: config.href, precacheController })],
  })
  const install = () => precacheController.install(new WorkerEvent('install'))
  async function read() {
    const [response] = await Promise.all(
      runtime.handleAll({ request: new Request(config.href), event: new WorkerEvent('fetch') }),
    )
    return response
  }
  return { install, fetch, read, open, precacheController }
}

afterEach(() => vi.unstubAllGlobals())

it.each([
  '<p>Maintenance</p>',
  JSON.stringify({ schemaVersion: 1, backendOrigin: 'http://insecure.test' }),
  JSON.stringify({ ...initial, allowServerSelection: 'no' }),
])('surfaces %s online without replacing a valid offline deployment', async invalid => {
  const { install, fetch, read } = worker()
  fetch.mockResolvedValueOnce(Response.json(initial))
  await install()
  fetch.mockResolvedValueOnce(Response.json(selected))
  expect(await (await read()).json()).toEqual(selected)
  fetch.mockResolvedValueOnce(new Response(invalid))
  expect(await (await read()).text()).toBe(invalid)
  expect(await (await read()).json()).toEqual(selected)
  fetch.mockResolvedValueOnce(Response.json(initial))
  expect(await (await read()).json()).toEqual(initial)
  expect(await (await read()).json()).toEqual(initial)
})

it('refuses invalid installation responses and repairs invalid entries left by an old worker', async () => {
  const { install, fetch, read, open, precacheController } = worker()
  fetch.mockResolvedValueOnce(new Response('maintenance'))
  await expect(install()).rejects.toThrow('部署配置无效')
  expect(await precacheController.matchPrecache(config.href)).toBeUndefined()
  await open(precacheController.strategy.cacheName).put(
    precacheController.getCacheKeyForURL(config.href)!,
    new Response('old error'),
  )
  await open('runtime').put(config.href, new Response('old error'))
  fetch.mockResolvedValueOnce(Response.json(initial))
  await install()
  expect(await (await read()).json()).toEqual(initial)
})
