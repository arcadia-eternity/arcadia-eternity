// @vitest-environment node
import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { hasOfflineResources, saveOfflineResources, type OfflineManifest } from '../offlineResources'

const origin = 'https://offline.example'
const asset = origin + '/index.html'
const mount = 'arcadia-static:/:'

function manifest(version: string): OfflineManifest {
  return {
    version,
    worker: 'offline-worker-' + version + '.js',
    bytes: version.length,
    files: [{ path: 'index.html', size: version.length, sha256: createHash('sha256').update(version).digest('hex') }],
  }
}

function browser(withLocks = true) {
  const entries = new Map<string, Map<string, Response>>()
  const put = vi.fn(async (cache: Map<string, Response>, url: string, response: Response) => {
    cache.set(url, response)
  })
  const cacheStorage = {
    keys: async () => [...entries.keys()],
    match: async (url: string, { cacheName }: { cacheName: string }) => entries.get(cacheName)?.get(url)?.clone(),
    open: async (name: string) => {
      const cache = entries.get(name) ?? new Map<string, Response>()
      entries.set(name, cache)
      return {
        match: async (url: string) => cache.get(url)?.clone(),
        put: (url: string, response: Response) => put(cache, url, response),
      }
    },
    delete: vi.fn(async (name: string) => entries.delete(name)),
  }
  const register = vi.fn(async () => ({ active: { state: 'activated' } }))
  const locks = new Map<string, Promise<void>>()
  const request = vi.fn((name: string, task: () => Promise<void>) => {
    const pending = (locks.get(name) ?? Promise.resolve()).then(task)
    locks.set(
      name,
      pending.catch(() => {}),
    )
    return pending
  })
  const download = vi.fn(async () => new Response('A'))
  const estimate = vi.fn(async (): Promise<StorageEstimate> => ({}))
  vi.stubGlobal('location', new URL(origin))
  vi.stubGlobal('navigator', {
    serviceWorker: { register },
    storage: { estimate },
    locks: withLocks ? { request } : undefined,
  })
  vi.stubGlobal('caches', cacheStorage)
  vi.stubGlobal('fetch', download)
  return { entries, register, download, put, request, estimate }
}

afterEach(() => vi.unstubAllGlobals())

const save = (version: string) => saveOfflineResources(manifest(version), () => {})

it('rejects same-length offline fallbacks and keeps the last activated build on quota failure', async () => {
  const { entries, register, download, put } = browser()
  await save('A')
  await expect(save('B')).rejects.toThrow('资源版本已更新')
  expect(register).toHaveBeenCalledTimes(1)
  expect([...entries.keys()]).toEqual([mount + 'A'])
  download.mockResolvedValueOnce(new Response('B'))
  put.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  await expect(save('B')).rejects.toThrow('空间不足')
  expect(await hasOfflineResources()).toBe(true)
  expect(
    await entries
      .get(mount + 'A')
      ?.get(asset)
      ?.text(),
  ).toBe('A')
  expect([...entries.keys()]).toEqual([mount + 'A'])
})

it('validates dynamic host settings independently of the build-time file size', async () => {
  const { download, register } = browser()
  const build = manifest('A')
  build.files = [{ path: 'arcadia-client.json', size: 1 }]
  download.mockResolvedValueOnce(Response.json({ schemaVersion: 1 }))
  await expect(saveOfflineResources(build, () => {})).rejects.toThrow('部署配置')
  expect(register).not.toHaveBeenCalled()
  download.mockResolvedValueOnce(Response.json({ schemaVersion: 1, backendOrigin: '/' }))
  await saveOfflineResources(build, () => {})
  expect(register).toHaveBeenCalledTimes(1)
})

it('serializes different builds by mount and rechecks readiness after another tab finishes', async () => {
  const { download, entries, request } = browser()
  const first = Promise.withResolvers<Response>()
  download.mockReturnValueOnce(first.promise).mockResolvedValueOnce(new Response('B'))
  const saved = Promise.all([save('A'), save('A'), save('B')])
  await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(1))
  expect(request.mock.calls.map(([key]) => key)).toEqual([mount, mount, mount])
  first.resolve(new Response('A'))
  await saved
  expect(download).toHaveBeenCalledTimes(2)
  expect([...entries.keys()]).toEqual([mount + 'B'])
  expect(
    await entries
      .get(mount + 'B')
      ?.get(asset)
      ?.text(),
  ).toBe('B')
})

it('leaves a concurrent commit intact when locks are unavailable and a download fails late', async () => {
  const { download, entries } = browser(false)
  const pending = Promise.withResolvers<Response>()
  download.mockReturnValueOnce(pending.promise)
  const late = save('A')
  await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(1))
  await save('A')
  pending.resolve(new Response(null, { status: 503 }))
  await expect(late).rejects.toThrow('503')
  expect(await hasOfflineResources()).toBe(true)
  expect(
    await entries
      .get(mount + 'A')
      ?.get(asset)
      ?.text(),
  ).toBe('A')
})

it('reclaims an interrupted download before checking space for the retry', async () => {
  const { entries, estimate } = browser()
  entries.set(mount + 'A', new Map([[asset, new Response('partial')]]))
  estimate.mockImplementation(async () => ({ quota: 1, usage: entries.has(mount + 'A') ? 1 : 0 }))
  await save('A')
  expect(await hasOfflineResources()).toBe(true)
  expect(
    await entries
      .get(mount + 'A')
      ?.get(asset)
      ?.text(),
  ).toBe('A')
})
