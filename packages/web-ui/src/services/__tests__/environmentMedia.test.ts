import { Blob as NodeBlob, File as NodeFile } from 'node:buffer'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { sha256Hex } from '@arcadia-eternity/const'
import { setServerContentText } from '@/i18n/serverContent'
import { distribution } from '../mediaDistribution'
import { registerPackageMedia } from '../mediaRegistry'
import { registerOwnedResource } from '../resourceTransport'
import { desktopMediaCache } from '../../../electron/media-cache'
import { writeMediaArchive } from '../mediaArchive'
import { importBrowserMedia } from '../browserMediaArchive'
import {
  battleUiUrl,
  clearMediaCache,
  listBrowserMediaCaches,
  digestPrefix,
  mediaCachePrefix,
  setBaseBattleUi,
  loadMedia,
  mediaEnvironment,
  peekMediaBytes,
  readMediaBytes,
  registerMediaEnvironment,
  trimStoredMedia,
  warmLocalMedia,
  type MediaResource,
} from '../mediaLoader'
import { registerEnvironmentSkins } from '../skins'
import { allEnvironmentAssets, createMediaPreloader, preloadMedia } from '../environmentMedia'
import { isMediaPreloading, mediaPreloadBatches } from '../mediaPreloadProgress'

const url = 'https://server.test/one.swf'
const cdn = 'https://cdn.test/other.swf'
function env(scope: string, resources: MediaResource[], local = false) {
  const content = { species: [], marks: [], skills: [] }
  const release = registerMediaEnvironment(content, scope, resources, local)
  return { environment: mediaEnvironment(content), release }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('resolves independent packages with different pins for one URL through the shared media cache', async () => {
  const first = Uint8Array.of(31, 33, 35)
  const second = Uint8Array.of(21, 23, 25)
  const install = (scope: string, bytes: Uint8Array) =>
    registerPackageMedia(scope, [{ id: 'sprite', kind: 'http', source: cdn, sha256: sha256Hex(bytes) }])
  const a = install('spring', first)
  const b = install('winter', second)
  const request = vi.fn().mockResolvedValueOnce(new Response(first)).mockResolvedValueOnce(new Response(second))
  vi.stubGlobal('fetch', request)
  try {
    expect(await readMediaBytes(a.urls.get('sprite')!)).toEqual(first)
    expect(await readMediaBytes(b.urls.get('sprite')!)).toEqual(second)
    expect(
      await readMediaBytes(url, env('identical', [{ id: 'same', source: url, sha256: sha256Hex(first) }])),
    ).toEqual(first)
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    a.release()
    b.release()
  }
})

it('uses identical package bytes for another server and URL, and prevents stale capability reads', async () => {
  const bytes = Uint8Array.of(70, 87, 83)
  const sha256 = sha256Hex(bytes)
  vi.stubGlobal('Blob', NodeBlob)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/movie')
  const embedded = registerOwnedResource(new Blob([bytes]))
  const source = env('personal', [{ id: 'sprite', source: embedded.url, kind: 'file', sha256 }], true)
  const first = env('server', [{ id: 'sprite', source: url, sha256 }])
  const second = env('another', [{ id: 'sprite', source: cdn, sha256 }])
  const fetcher = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', fetcher)
  const value = await readMediaBytes(url, first)
  expect([...value]).toEqual([...bytes])
  value.fill(0)
  source.release()
  embedded.release()
  expect(await readMediaBytes(cdn, second)).toEqual(bytes)
  await expect(readMediaBytes(embedded.url, source)).rejects.toThrow()
  expect(fetcher).not.toHaveBeenCalled()
})
it('rejects a wrong digest, retries, and isolates unhashed URLs by environment', async () => {
  const bytes = Uint8Array.of(3, 4, 5)
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response('stale'))
    .mockResolvedValueOnce(new Response('wrong'))
    .mockResolvedValueOnce(new Response(bytes))
    .mockResolvedValueOnce(new Response('a'))
    .mockResolvedValueOnce(new Response('b'))
  vi.stubGlobal('fetch', fetcher)
  const declared = env('revision-2', [{ id: 'sprite', source: url, sha256: sha256Hex(bytes) }])
  await expect(readMediaBytes(url, declared)).rejects.toThrow('清单')
  expect(await readMediaBytes(url, declared)).toEqual(bytes)
  const a = await readMediaBytes(url, env('revision-a', []))
  const b = await readMediaBytes(url, env('revision-b', []))
  expect(a).not.toEqual(b)
  expect(fetcher).toHaveBeenCalledTimes(5)
  expect(fetcher.mock.calls.slice(0, 2).map(call => call[1].cache)).toEqual(['default', 'reload'])
})

it('shares concurrent requests by digest and retries a working mirror when the first fails integrity', async () => {
  const bytes = Uint8Array.of(8, 10, 4)
  const sha256 = sha256Hex(bytes)
  const first = env('mirror-a', [{ id: 'movie', source: url, sha256 }])
  const second = env('mirror-b', [{ id: 'movie', source: cdn, sha256 }])
  const request = vi.fn(async (address: string) => new Response(address === url ? Uint8Array.of(0) : bytes))
  vi.stubGlobal('fetch', request)
  const results = await Promise.allSettled([readMediaBytes(url, first), readMediaBytes(cdn, second)])
  expect(results[0].status).toBe('rejected')
  expect(results[1]).toEqual({ status: 'fulfilled', value: bytes })
  expect(request).toHaveBeenCalledTimes(3)
  const good = Uint8Array.of(5, 5, 5)
  request.mockImplementation(async () => new Response(good))
  const shared = env(
    'mirrors',
    [url, cdn].map(source => ({ id: source, source, sha256: sha256Hex(good) })),
  )
  const controller = new AbortController()
  const cancelled = readMediaBytes(url, { ...shared, signal: controller.signal })
  const other = readMediaBytes(cdn, shared)
  controller.abort()
  await expect(cancelled).rejects.toThrow()
  expect(await other).toEqual(good)
  expect(request).toHaveBeenCalledTimes(4)
})

it('reuses previously unpinned bytes when a later package declares their hash', async () => {
  const bytes = Uint8Array.of(71, 52, 33)
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  await readMediaBytes(url, env('unversioned', []))
  expect(await readMediaBytes(cdn, env('versioned', [{ id: 'same', source: cdn, sha256: sha256Hex(bytes) }]))).toEqual(
    bytes,
  )
  expect(fetcher).toHaveBeenCalledOnce()
})

function mockBrowserCache() {
  const cachesByName = new Map<string, Map<string, Response>>()
  const bodyRead = vi.fn()
  const writes = vi.fn()
  const storage = {
    keys: vi.fn(async () => [...cachesByName.keys()]),
    has: async (name: string) => cachesByName.has(name),
    async open(name: string) {
      const items = cachesByName.get(name) ?? new Map<string, Response>()
      cachesByName.set(name, items)
      return {
        keys: async () => [...items.keys()].map(key => new Request(key)),
        match: async (request: Request) => items.get(request.url)?.clone(),
        put: async (key: string, value: Response) => {
          writes(key)
          items.set(key, value.clone())
        },
      }
    },
    async match(key: string, options?: { cacheName?: string }) {
      for (const [name, items] of cachesByName)
        if (!options?.cacheName || name === options.cacheName) {
          const hit = items.get(key)
          if (hit) {
            const response = hit.clone()
            const body = response.body
            Object.defineProperty(response, 'body', {
              get: () => {
                bodyRead(key)
                return body
              },
            })
            return response
          }
        }
    },
    delete: (name: string) => cachesByName.delete(name),
  }
  vi.stubGlobal('caches', storage)
  return { cachesByName, bodyRead, writes, keys: storage.keys }
}

it.each([true, false])('recovers offline from a same-size damaged copy (damaged first: %s)', async damagedFirst => {
  const { cachesByName, keys } = mockBrowserCache()
  const good = Uint8Array.from(new TextEncoder().encode('OggSverified-' + damagedFirst))
  const damaged = good.slice()
  damaged[4] = good[4]! ^ 1
  const sha256 = sha256Hex(good)
  const key = digestPrefix + sha256
  const scope = 'damaged-' + damagedFirst
  const { environment } = env(scope, [{ id: 'audio', source: url, sha256 }])
  const headers = { 'Content-Length': String(good.length) }
  const local = new Map([[key, new Response(damaged, { headers })]])
  const shared = new Map([[key, new Response(good, { headers })]])
  if (!damagedFirst) cachesByName.set(mediaCachePrefix + 'shared', shared)
  cachesByName.set(mediaCachePrefix + scope, local)
  const request = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', request)
  const check = () =>
    preloadMedia([{ url, kind: 'audio' }], environment, new AbortController().signal, {
      save: vi.fn(),
      verifySaved: true,
    })
  if (damagedFirst) {
    cachesByName.set('service-worker', new Map([[key, new Response(good)]]))
    expect(await check()).toBe(1)
    expect(request).toHaveBeenCalledOnce()
    request.mockClear()
    keys.mockClear()
    cachesByName.set(mediaCachePrefix + 'shared', shared)
  }
  expect(await readMediaBytes(url, { environment, kind: 'audio' })).toEqual(good)
  expect(keys).toHaveBeenCalledTimes(damagedFirst ? 1 : 0)
  if (damagedFirst) expect(new Uint8Array(await local.get(key)!.clone().arrayBuffer())).toEqual(good)
  expect(await check()).toBe(0)
  expect(new Uint8Array(await local.get(key)!.clone().arrayBuffer())).toEqual(good)
  trimStoredMedia(0)
  await clearMediaCache('shared')
  expect(await readMediaBytes(url, { environment, kind: 'audio' })).toEqual(good)
  expect(request).not.toHaveBeenCalled()
})

it.each(['critical', 'manual'])('releases a cancelled %s preload before a slow shared write settles', async mode => {
  const { environment } = env('cancel-write-' + mode, [])
  const source = 'https://media.test/cancel-write-' + mode
  const write = Promise.withResolvers<void>()
  const writeMediaCache = vi.fn(async (_scope: string, key: string) => {
    if (key === source) return write.promise
  })
  vi.stubGlobal('arcadiaDesktop', { readMediaCache: async () => null, writeMediaCache })
  const request = vi.fn(async () => new Response('OggS' + mode))
  vi.stubGlobal('fetch', request)
  const controller = new AbortController()
  const done = vi.fn()
  const batch = preloadMedia(
    [{ url: source }],
    environment,
    controller.signal,
    mode === 'manual' ? { save: vi.fn() } : {},
  ).then(done)
  try {
    await vi.waitFor(() => expect(writeMediaCache).toHaveBeenCalledOnce())
    const playback = readMediaBytes(source, { environment })
    const deferred = preloadMedia([{ url: source + '-next' }], environment, new AbortController().signal, {
      priority: 'deferred',
    })
    controller.abort()
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce())
    expect(await deferred).toBe(0)
    expect(request).toHaveBeenCalledTimes(2)
    expect(writeMediaCache).toHaveBeenCalledTimes(2)
    const cleared = vi.fn()
    const clearing = clearMediaCache(environment.scope).then(cleared)
    await Promise.resolve()
    expect(cleared).not.toHaveBeenCalled()
    write.reject(new Error('late failure'))
    expect(new TextDecoder().decode(await playback)).toBe('OggS' + mode)
    await clearing
    expect(cleared).toHaveBeenCalledOnce()
  } finally {
    write.resolve()
    await batch
  }
})

it('pauses a full browser cache for this sweep and resumes on explicit retry', async () => {
  const { writes } = mockBrowserCache()
  const { environment } = env('quota-sweep', [])
  const items = Array.from({ length: 12 }, (_, i) => ({ url: 'https://media.test/quota/' + i }))
  const request = vi.fn(async (url: string) => new Response('OggS' + url))
  vi.stubGlobal('fetch', request)
  writes.mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  const controller = new AbortController()
  try {
    expect(await preloadMedia(items, environment, controller.signal, { background: true, retry: true })).toBe(12)
    expect(writes.mock.calls.length).toBeLessThanOrEqual(3)
    expect(request.mock.calls.length).toBeLessThanOrEqual(3)
    const batch = mediaPreloadBatches.value[0]!
    expect(batch).toMatchObject({ failed: 12, completed: 12, state: 'finished' })
    trimStoredMedia(0)
    expect((await readMediaBytes(items.at(-1)!.url, { environment, kind: 'audio' })).length).toBeGreaterThan(0)
    writes.mockReset()
    batch.retry!()
    await vi.waitFor(() => expect(batch).toMatchObject({ failed: 0, completed: 12, state: 'finished' }))
    expect(writes).toHaveBeenCalledTimes(24)
    expect(request).toHaveBeenCalledTimes(12)
  } finally {
    controller.abort()
  }
})

it('accounts for a partial shared import and clears only the chosen browser revision', async () => {
  const { cachesByName, writes } = mockBrowserCache()
  const first = new TextEncoder().encode('OggSfirst')
  const second = new TextEncoder().encode('OggSsecond')
  const { result } = await writeMediaArchive(
    async function* () {
      for (const bytes of [first, second]) yield { digest: sha256Hex(bytes), bytes }
    },
    stream => new Response(stream).arrayBuffer(),
  )
  const file = new NodeFile([result], 'cache.tar') as unknown as File
  writes
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
  await expect(importBrowserMedia(file)).rejects.toThrow('共享缓存已保存 1 个资源')
  const revision = (version: string) => JSON.stringify(['https://cdn.test', 'ranked', version])
  const key = digestPrefix + sha256Hex(second)
  for (const name of [
    mediaCachePrefix + revision('old'),
    mediaCachePrefix + revision('current'),
    'service-worker',
    'profile',
  ])
    await (
      await caches.open(name)
    ).put(key, new Response(second, { headers: { 'Content-Length': String(second.length) } }))
  expect(await listBrowserMediaCaches()).toEqual([
    { scope: 'shared', files: 1, bytes: first.length },
    { scope: revision('old'), files: 1, bytes: second.length },
    { scope: revision('current'), files: 1, bytes: second.length },
  ])
  await clearMediaCache(revision('old'))
  await clearMediaCache('shared')
  expect([...cachesByName.keys()]).toEqual([mediaCachePrefix + revision('current'), 'service-worker', 'profile'])
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const { environment } = env(revision('current'), [{ id: 'clip', source: url, sha256: sha256Hex(second) }])
  expect([...(await readMediaBytes(url, { environment, kind: 'audio' }))]).toEqual([...second])
  expect(request).not.toHaveBeenCalled()
})

it('does not detach the shared cache while another tab holds an import lock', async () => {
  const { cachesByName } = mockBrowserCache()
  const name = mediaCachePrefix + 'shared'
  await caches.open(name)
  const request = vi.fn(async (_name: string, _options: LockOptions, run: LockGrantedCallback<unknown>) => run(null))
  vi.stubGlobal('navigator', { locks: { request } })
  await expect(clearMediaCache('shared')).rejects.toThrow('正在使用')
  expect(request).toHaveBeenCalledWith(name, { mode: 'exclusive', ifAvailable: true }, expect.any(Function))
  expect(cachesByName.has(name)).toBe(true)
})

it('warms verified desktop files from another scope and installed media without network or new copies', async ({
  onTestFinished,
}) => {
  const root = await mkdtemp(join(tmpdir(), 'local-team-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const stored = Uint8Array.from(new TextEncoder().encode('OggSdisk'))
  const installed = Uint8Array.from(new TextEncoder().encode('OggSinstalled'))
  const cache = desktopMediaCache(root, async digest => (digest === sha256Hex(installed) ? installed : null))
  await cache.write('imported', digestPrefix + sha256Hex(stored), stored)
  const readMediaCache = vi.fn(async (...args: Parameters<typeof cache.read>) => {
    const bytes = await cache.read(...args)
    return bytes && Uint8Array.from(bytes)
  })
  vi.stubGlobal('arcadiaDesktop', { readMediaCache, writeMediaCache: cache.write })
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const resources = [stored, installed].map((bytes, index) => ({
    id: `clip-${index}`,
    source: `https://media.test/disk-${index}`,
    sha256: sha256Hex(bytes),
  }))
  const { environment } = env('local-team', resources)
  for (const { source } of resources) {
    expect(await warmLocalMedia(source, { environment, kind: 'audio' })).toBe(true)
    expect(await readMediaBytes(source, { environment, kind: 'audio' })).toEqual(
      source === resources[0]!.source ? stored : installed,
    )
  }
  expect(readMediaCache).toHaveBeenCalledTimes(2)
  expect(await cache.usage('local-team')).toEqual({ files: 0, bytes: 0 })
  expect(fetcher).not.toHaveBeenCalled()
})

it('skips missing and corrupt browser entries without downloads or poisoning later playback', async () => {
  const { cachesByName, writes } = mockBrowserCache()
  const bytes = Uint8Array.from(new TextEncoder().encode('OggSbrowser-disk'))
  const sha256 = sha256Hex(bytes)
  const source = 'https://media.test/browser-disk'
  const { environment } = env('browser-disk', [{ id: 'audio', source, sha256 }])
  const options = { environment, kind: 'audio' as const }
  const fetcher = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  expect(await warmLocalMedia(source, options)).toBe(false)
  const entries = new Map([[digestPrefix + sha256, new Response('OggScorrupt')]])
  cachesByName.set('previous', entries)
  expect(await warmLocalMedia(source, options)).toBe(false)
  expect(peekMediaBytes(source, 'audio', environment)).toBeUndefined()
  entries.set(digestPrefix + sha256, new Response(bytes))
  expect(await warmLocalMedia(source, options)).toBe(true)
  expect(peekMediaBytes(source, 'audio', environment)).toEqual(bytes)
  expect(fetcher).not.toHaveBeenCalled()
  expect(writes).not.toHaveBeenCalled()
})

it('allows playback to recover a concurrent local miss and does not hold an active download open', async () => {
  const probe = Promise.withResolvers<Uint8Array | null>()
  const source = 'https://media.test/concurrent-miss'
  const { environment } = env('concurrent-miss', [])
  const options = { environment, kind: 'audio' as const }
  vi.stubGlobal('arcadiaRemotePlay', {
    readMediaCache: vi.fn().mockReturnValueOnce(probe.promise).mockResolvedValue(null),
  })
  const fetcher = vi.fn(
    (_url: string, { signal }: RequestInit) =>
      new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason))
      }),
  )
  vi.stubGlobal('fetch', fetcher)
  const controller = new AbortController()
  const local = warmLocalMedia(source, options)
  const playback = readMediaBytes(source, { ...options, signal: controller.signal })
  probe.resolve(null)
  expect(await local).toBe(false)
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  expect(await warmLocalMedia(source, options)).toBe(false)
  controller.abort()
  await expect(playback).rejects.toThrow()
  expect(fetcher.mock.calls[0]![1].signal?.aborted).toBe(true)
})

it('reads registered local files by digest but never follows arbitrary file declarations or expired leases', async () => {
  const source = 'http://127.0.0.1:4312/local-content/lease/movie'
  const bytes = Uint8Array.of(72, 32, 22)
  const sha256 = sha256Hex(bytes)
  const local = env('local-prewarm', [{ id: 'movie', source, kind: 'file', sha256 }], true)
  const mirror = env('remote-prewarm', [{ id: 'movie', source: cdn, sha256 }])
  const remote = env('other-prewarm', [{ id: 'other', source: url, kind: 'file', sha256: sha256Hex('other') }], true)
  const fetcher = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  try {
    expect(await warmLocalMedia(cdn, mirror)).toBe(true)
    expect(await warmLocalMedia(url, remote)).toBe(false)
  } finally {
    local.release()
    remote.release()
  }
  expect(await warmLocalMedia(source, local)).toBe(false)
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(source, expect.objectContaining({ redirect: 'error' }))
})

it('discards an uncancellable disk response after the last consumer leaves', async () => {
  const source = 'https://media.test/late-read'
  const { environment } = env('late-read', [])
  const disk = Promise.withResolvers<Uint8Array>()
  const readMediaCache = vi.fn(() => disk.promise)
  vi.stubGlobal('arcadiaDesktop', { readMediaCache })
  const controller = new AbortController()
  const local = warmLocalMedia(source, { environment, signal: controller.signal, kind: 'audio' })
  await vi.waitFor(() => expect(readMediaCache).toHaveBeenCalledOnce())
  controller.abort()
  await expect(local).rejects.toThrow()
  disk.resolve(new TextEncoder().encode('OggSlate'))
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(peekMediaBytes(source, 'audio', environment)).toBeUndefined()
})

it('saves installed skin media with its environment, sharing default pins and skipping unrelated species', async () => {
  const { cachesByName } = mockBrowserCache()
  const catalog = { species: [{ id: 'pet' }], marks: [], skills: [] } as unknown as Parameters<
    typeof allEnvironmentAssets
  >[0]
  const make = (id: string) => ({
    kind: 'http' as const,
    id,
    source: 'https://cdn.test/' + id + '.ogg',
    sha256: sha256Hex(new TextEncoder().encode('OggS' + id)),
    mime: 'audio/ogg' as const,
  })
  const shared = make('shared')
  const extra = make('style')
  const other = make('unrelated')
  const release = registerMediaEnvironment(catalog, 'skin-save', [shared])
  const detach = registerEnvironmentSkins(catalog, 'local', [
    {
      urls: {},
      pack: {
        format: 'arcadia.skins.v2',
        name: 'styles',
        version: '1.0.0',
        license: 'MIT',
        resources: [shared, extra, other],
        skins: [shared, extra, other].map(({ id }) => ({
          id,
          name: id,
          species: id === other.id ? 'other' : 'pet',
          ...(id === extra.id ? { forms: { active: { cry: id } } } : { cry: id }),
        })),
      },
    },
  ])
  try {
    const environment = mediaEnvironment(catalog)
    const save = vi.fn()
    const request = vi.fn(async (url: string) => new Response('OggS' + (url === extra.source ? extra.id : shared.id)))
    vi.stubGlobal('fetch', request)
    const assets = allEnvironmentAssets(catalog, environment)
    expect(await preloadMedia(assets, environment, new AbortController().signal, { save })).toBe(0)
    expect(save).toHaveBeenLastCalledWith(2, 2, 0)
    expect(request).toHaveBeenCalledTimes(2)
    expect(cachesByName.get('arcadia-environment-media-v1/skin-save')?.size).toBe(2)
  } finally {
    detach()
    release()
  }
})

it('reopens persisted bytes by hash after a cold start, including an originally unpinned URL', async () => {
  const { cachesByName } = mockBrowserCache()
  const bytes = Uint8Array.of(81, 23, 31)
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  const environment = env('saved', []).environment
  expect(await preloadMedia([{ url, limit: 100 }], environment, new AbortController().signal)).toBe(0)
  vi.resetModules()
  const cold = await import('../mediaLoader')
  const catalog = { species: [], skills: [], marks: [] }
  cold.registerMediaEnvironment(catalog, 'different server', [{ id: 'movie', source: cdn, sha256: sha256Hex(bytes) }])
  expect(await cold.readMediaBytes(cdn, { environment: cold.mediaEnvironment(catalog) })).toEqual(bytes)
  expect(fetcher).toHaveBeenCalledOnce()
  expect(await cold.mediaCacheUsage('saved')).toEqual({ files: 1, bytes: bytes.length })
  expect(await cold.mediaCacheUsage('different server')).toEqual({ files: 0, bytes: 0 })
  await cold.clearMediaCache('saved')
  expect(await cold.mediaCacheUsage('saved')).toEqual({ files: 0, bytes: 0 })
  expect(cachesByName.size).toBe(0)
})

it('checks individual objects on cold sweeps, warms the team, and restores only an evicted alias target', async () => {
  const { cachesByName, bodyRead, writes } = mockBrowserCache()
  const items = ['team', 'pinned', 'mutable'].map(id => ({
    id,
    url: 'https://cdn.test/partial/' + id,
    kind: 'audio' as const,
  }))
  const bytes = items.map(({ id }) => new TextEncoder().encode('OggS' + id))
  const digestKeys = bytes.map(value => 'https://arcadia-media.invalid/sha256/' + sha256Hex(value))
  const resources = items.map((asset, i) => ({
    id: asset.id,
    source: asset.url,
    sha256: i < 2 ? sha256Hex(bytes[i]!) : undefined,
  }))
  const environment = env('partial', resources).environment
  const signal = new AbortController().signal
  const fetcher = vi.fn(async (address: string) => new Response(bytes[items.findIndex(item => item.url === address)]))
  vi.stubGlobal('fetch', fetcher)
  expect(await preloadMedia(items, environment, signal, { background: true })).toBe(0)
  expect(fetcher).toHaveBeenCalledTimes(3)
  fetcher.mockClear()
  writes.mockClear()
  bodyRead.mockClear()

  vi.resetModules()
  const cold = await import('../environmentMedia')
  const { mediaPreloadBatches } = await import('../mediaPreloadProgress')
  expect(
    await cold.preloadMedia(items, environment, signal, { background: true, teamUrls: new Set([items[0]!.url]) }),
  ).toBe(0)
  expect(mediaPreloadBatches.value[0]?.cached).toBe(2)
  expect(new Set(bodyRead.mock.calls.map(([key]) => key))).toEqual(new Set([digestKeys[0]]))
  expect(writes).not.toHaveBeenCalled()
  expect(fetcher).not.toHaveBeenCalled()

  const cache = [...cachesByName.values()][0]!
  cache.delete(digestKeys[2]!)
  bodyRead.mockClear()
  const save = vi.fn()
  expect(await cold.preloadMedia(items, environment, signal, { save })).toBe(0)
  expect(fetcher.mock.calls.map(([source]) => source)).toEqual([items[2]!.url])
  expect(writes.mock.calls.map(([key]) => key)).toEqual([digestKeys[2], items[2]!.url])
  expect(bodyRead).not.toHaveBeenCalled()
  expect(save).toHaveBeenLastCalledWith(3, 3, 0)

  cache.delete(digestKeys[2]!)
  writes.mockClear()
  expect(await cold.preloadMedia(items, environment, signal, { background: true })).toBe(0)
  expect(writes.mock.calls.map(([key]) => key)).toEqual([digestKeys[2], items[2]!.url])
  expect(fetcher).toHaveBeenCalledOnce()
  expect(mediaPreloadBatches.value[0]?.cached).toBe(2)
})

it.each(['background', 'manual'])(
  'keeps %s browser downloads out of the team cache and reopens them offline',
  async mode => {
    const { bodyRead } = mockBrowserCache()
    const { environment } = env('bulk-' + mode, [])
    const items = ['team', 'first', 'last'].map(id => ({
      url: `https://cache.test/${mode}/${id}`,
      kind: 'audio' as const,
    }))
    const clips = items.map((_, index) => {
      const bytes = new Uint8Array(640 * 1024)
      bytes.set([79, 103, 103, 83, index, mode.length])
      return bytes
    })
    const fetcher = vi.fn(async (url: string) => new Response(clips[items.findIndex(item => item.url === url)]))
    vi.stubGlobal('fetch', fetcher)
    const signal = new AbortController().signal
    const options = { environment, kind: 'audio' as const }
    const team = items[0]!.url
    const first = items[1]!.url
    const last = items[2]!.url
    if (mode === 'manual') await readMediaBytes(team, options)
    const batch = mode === 'manual' ? { save: vi.fn() } : { background: true, teamUrls: new Set([team]) }
    expect(await preloadMedia(items, environment, signal, batch)).toBe(0)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(peekMediaBytes(first, 'audio', environment)).toBeUndefined()
    expect(peekMediaBytes(last, 'audio', environment)?.[4]).toBe(2)
    expect(peekMediaBytes(team, 'audio', environment)?.[4]).toBe(0)
    bodyRead.mockClear()
    expect((await readMediaBytes(team, options))[4]).toBe(0)
    expect(bodyRead).not.toHaveBeenCalled()
    expect(sha256Hex(await readMediaBytes(first, options))).toBe(sha256Hex(clips[1]!))
    expect(bodyRead).toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledTimes(3)
  },
)

it('trims only persisted desktop media and lets foreground playback claim an in-flight disk fill', async ({
  onTestFinished,
}) => {
  const root = await mkdtemp(join(tmpdir(), 'media-trim-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const cache = desktopMediaCache(root)
  const readMediaCache = vi.fn(async (...args: Parameters<typeof cache.read>) => {
    const bytes = await cache.read(...args)
    return bytes && Uint8Array.from(bytes)
  })
  const writeMediaCache = vi.fn(cache.write)
  vi.stubGlobal('arcadiaDesktop', { readMediaCache, hasMediaCache: cache.has, writeMediaCache })
  const source = 'https://media.test/large-clip'
  const clip = new Uint8Array(2 * 1024 * 1024)
  clip.set([79, 103, 103, 83, 42])
  const sha256 = sha256Hex(clip)
  const { environment } = env('disk-trim', [{ id: 'clip', source, sha256 }])
  const options = { environment, kind: 'audio' as const }
  const response = Promise.withResolvers<Response>()
  const fetcher = vi.fn(() => response.promise)
  vi.stubGlobal('fetch', fetcher)
  const items = [{ url: source, kind: 'audio' as const }]
  const sweep = preloadMedia(items, environment, new AbortController().signal, { background: true })
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  const playback = readMediaBytes(source, options)
  response.resolve(new Response(clip))
  expect(await sweep).toBe(0)
  expect(sha256Hex(await playback)).toBe(sha256)
  expect(writeMediaCache).toHaveBeenCalledOnce()
  expect(peekMediaBytes(source, 'audio', environment)?.[4]).toBe(42)
  trimStoredMedia(0)
  expect(peekMediaBytes(source, 'audio', environment)).toBeUndefined()
  readMediaCache.mockClear()
  expect(sha256Hex(await readMediaBytes(source, options))).toBe(sha256)
  expect(readMediaCache).toHaveBeenCalledOnce()
  expect(fetcher).toHaveBeenCalledOnce()
  expect(writeMediaCache).toHaveBeenCalledOnce()
})

it('reuses a large clip between download completion and the end of a slow disk write', async () => {
  const source = 'https://media.test/slow-write'
  const { environment } = env('slow-write', [])
  const bytes = new Uint8Array(2 * 1024 * 1024)
  bytes.set([79, 103, 103, 83, 71])
  const fetcher = vi.fn(async () => new Response(bytes))
  const writing = Promise.withResolvers<void>()
  const writeMediaCache = vi.fn(() => writing.promise)
  vi.stubGlobal('fetch', fetcher)
  vi.stubGlobal('arcadiaDesktop', { readMediaCache: async () => null, writeMediaCache })
  const items = [{ url: source, kind: 'audio' as const }]
  const sweep = preloadMedia(items, environment, new AbortController().signal, { background: true })
  try {
    await vi.waitFor(() => expect(writeMediaCache).toHaveBeenCalledOnce())
    expect(peekMediaBytes(source, 'audio', environment)?.[4]).toBe(71)
  } finally {
    writing.resolve()
    await sweep
  }
  expect((await readMediaBytes(source, { environment, kind: 'audio' }))[4]).toBe(71)
  expect(fetcher).toHaveBeenCalledOnce()
  expect(writeMediaCache).toHaveBeenCalledOnce()
})

it('keeps a failed disk write playable without downloading it again after trimming', async () => {
  const source = 'https://media.test/no-space'
  const { environment } = env('no-space', [])
  const bytes = new Uint8Array(2 * 1024 * 1024)
  bytes.set([79, 103, 103, 83, 55])
  const fetcher = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  vi.stubGlobal('arcadiaDesktop', {
    readMediaCache: async () => null,
    writeMediaCache: async () => {
      throw new Error('quota')
    },
  })
  const signal = new AbortController().signal
  expect(await preloadMedia([{ url: source, kind: 'audio' }], environment, signal, { background: true })).toBe(1)
  trimStoredMedia(0)
  expect(peekMediaBytes(source, 'audio', environment)?.[4]).toBe(55)
  expect(sha256Hex(await readMediaBytes(source, { environment, kind: 'audio' }))).toBe(sha256Hex(bytes))
  expect(fetcher).toHaveBeenCalledOnce()
})

it('shares automatic desktop writes across preloading and playback and reports explicit save errors', async () => {
  const bytes = new TextEncoder().encode('OggSdesktop')
  const source = 'https://cdn.test/desktop-sound'
  const resources = [{ id: 'sound', source, sha256: sha256Hex(bytes) }]
  const catalog = { species: [], skills: [], marks: [] }
  registerMediaEnvironment(catalog, 'desktop', resources)
  setServerContentText(catalog)
  const writeMediaCache = vi.fn(async (_scope: string, _key: string, _bytes: Uint8Array) => {})
  const readMediaCache = vi.fn(async () => null)
  const hasMediaCache = vi.fn(async () => false)
  const fetcher = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('arcadiaDesktop', { readMediaCache, writeMediaCache, hasMediaCache })
  vi.stubGlobal('fetch', fetcher)
  const items = [{ url: source, kind: 'audio' as const }]
  const signal = new AbortController().signal
  try {
    const environment = mediaEnvironment(catalog)
    await Promise.all([loadMedia('audio', source, signal), preloadMedia(items, environment, signal)])
    expect(writeMediaCache).toHaveBeenCalledOnce()
    const [scope, key, written] = writeMediaCache.mock.calls[0]!
    expect(scope).toBe('desktop')
    expect(key).toBe('https://arcadia-media.invalid/sha256/' + resources[0]!.sha256)
    expect([...written]).toEqual([...bytes])
    expect(fetcher).toHaveBeenCalledOnce()
    hasMediaCache.mockResolvedValueOnce(true)
    readMediaCache.mockClear()
    expect(await preloadMedia(items, environment, signal, { background: true })).toBe(0)
    expect(hasMediaCache).toHaveBeenCalledWith('desktop', key, 16 * 1024 * 1024, false)
    expect(readMediaCache).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(writeMediaCache).toHaveBeenCalledOnce()
    writeMediaCache.mockRejectedValue(new Error('quota'))
    const other = [{ url: 'https://cdn.test/desktop-new', kind: 'audio' as const }]
    expect(await preloadMedia(other, environment, signal)).toBe(0)
    const save = vi.fn()
    expect(await preloadMedia(other, environment, signal, { save })).toBe(1)
    expect(save).toHaveBeenLastCalledWith(1, 1, 1)
  } finally {
    setServerContentText(null)
  }
})

it('shares one imported Blob stream across a room, a mirror and consumers with different size limits', async () => {
  vi.stubGlobal('Blob', NodeBlob)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:shared/movie')
  const bytes = Uint8Array.of(11, 8, 22)
  const blob = new Blob([bytes])
  const stream = vi.spyOn(blob, 'stream')
  const owned = registerOwnedResource(blob)
  const hash = sha256Hex(bytes)
  const room = env('blob-room', [{ id: 'pet', source: owned.url, kind: 'file', sha256: hash }], true)
  const mirror = env('blob-mirror', [{ id: 'pet', source: cdn, sha256: hash }])
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  try {
    const cancel = new AbortController()
    const first = readMediaBytes(owned.url, { ...room, signal: cancel.signal, maxBytes: 64 })
    const narrow = readMediaBytes(owned.url, { ...room, maxBytes: 2 })
    const remaining = readMediaBytes(cdn, mirror)
    cancel.abort()
    await expect(first).rejects.toThrow()
    await expect(narrow).rejects.toThrow('大小')
    expect(await remaining).toEqual(bytes)
    expect(stream).toHaveBeenCalledOnce()
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    room.release()
    owned.release()
  }
  await expect(readMediaBytes(owned.url, room)).rejects.toThrow('释放')
})

it('shares local session reads, checks each token lifetime, and retries an interrupted last consumer', async () => {
  const bytes = Uint8Array.of(67, 4, 9, 50)
  const local = 'http://127.0.0.1:4321/local-content/test/animation'
  const room = env('local-session', [{ id: 'pet', kind: 'file', source: local, sha256: sha256Hex(bytes) }], true)
  let respond!: (value: Response) => void
  const fetcher = vi.fn(
    () =>
      new Promise<Response>(resolve => {
        respond = resolve
      }),
  )
  vi.stubGlobal('fetch', fetcher)
  const stop = new AbortController()
  const first = readMediaBytes(local, { ...room, signal: stop.signal })
  const second = readMediaBytes(local, { ...room, maxBytes: 16 })
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  stop.abort()
  await expect(first).rejects.toThrow()
  room.release()
  respond(new Response(bytes))
  await expect(second).rejects.toThrow('释放')
  const next = env('new-session', [{ id: 'pet', source: url, sha256: sha256Hex(bytes) }])
  const last = new AbortController()
  const interrupted = readMediaBytes(url, { ...next, signal: last.signal })
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  last.abort()
  await expect(interrupted).rejects.toThrow()
  const retry = readMediaBytes(url, next)
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3))
  respond(new Response(bytes))
  expect(await retry).toEqual(bytes)
})

it('lets a larger consumer retry a stream capped by a stricter first caller', async () => {
  const bytes = Uint8Array.of(15, 123, 73)
  const fetcher = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  const source = env('limits', [])
  const small = readMediaBytes(url, { ...source, maxBytes: 2 })
  const large = readMediaBytes(url, { ...source, maxBytes: 4 })
  await expect(small).rejects.toThrow('大小')
  expect(await large).toEqual(bytes)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('warms all declared media once per environment and promotes a queued battle asset without rereading it', async () => {
  const content = { species: [], skills: [], marks: [] }
  const resources = Array.from({ length: 7 }, (_, i) => ({ id: 'icon-' + i, source: 'https://cdn.test/sweep/' + i }))
  registerMediaEnvironment(content, 'bulk', resources)
  const environment = mediaEnvironment(content)
  const responses = new Map<string, (r: Response) => void>()
  const fetcher = vi.fn(
    (url: string) =>
      new Promise<Response>(resolve => {
        responses.set(url, resolve)
      }),
  )
  vi.stubGlobal('fetch', fetcher)
  const app = createMediaPreloader('环境全量预载', 'environment')
  const settings = { battleRenderer: 'image', background: 'random', battleMusic: 'random' }
  try {
    app.update(content, [], settings)
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3))
    const urgent = resources[6]!.source
    const controller = new AbortController()
    const battle = readMediaBytes(urgent, { environment, signal: controller.signal })
    await vi.waitFor(() => expect(responses.has(urgent)).toBe(true))
    controller.abort()
    await expect(battle).rejects.toThrow()
    responses.get(urgent)!(new Response('promoted'))
    for (const item of resources.slice(0, 6)) {
      await vi.waitFor(() => expect(responses.has(item.source)).toBe(true))
      responses.get(item.source)!(new Response(item.id))
    }
    await vi.waitFor(() => expect(isMediaPreloading.value).toBe(false))
    app.update(content, [], settings)
    expect(new TextDecoder().decode(await readMediaBytes(urgent, { environment }))).toBe('promoted')
    expect(fetcher).toHaveBeenCalledTimes(resources.length)
  } finally {
    app.stop()
  }
})

it('waits for the current roster and shares its resolved element icons with the renderer', async () => {
  const catalog = { species: [], skills: [], marks: [] }
  const source = 'https://roster.test/twin-elements'
  registerMediaEnvironment(catalog, 'roster', [
    {
      id: 'custom-icon',
      source,
      tags: ['battle-ui:element:Water', 'battle-ui:element:Ice'],
    },
  ])
  const read = Promise.withResolvers<Response>()
  const fetcher = vi.fn(() => read.promise)
  vi.stubGlobal('fetch', fetcher)
  const preloader = createMediaPreloader('当前对战')
  const settings = { battleRenderer: 'image', background: 'random', battleMusic: 'random' }
  try {
    preloader.update(catalog, [{ species: 'pet', elements: ['Water', 'Ice'] }], settings)
    const done = vi.fn()
    const waiting = preloader.ready!.then(done)
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    expect(done).not.toHaveBeenCalled()
    const png = new Uint8Array(24)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    png.set([73, 72, 68, 82], 12)
    png[19] = png[23] = 1
    read.resolve(new Response(png))
    await waiting
    expect(done).toHaveBeenCalledWith(0)
    const environment = mediaEnvironment(catalog)
    expect(await readMediaBytes(battleUiUrl('element:Ice', true, environment), { environment })).toEqual(png)
    expect(fetcher).toHaveBeenCalledOnce()
  } finally {
    preloader.stop()
  }
})

it('defers only declared mark icons referenced by visible skills in this catalog', async () => {
  const catalog = {
    species: [],
    skills: [
      { id: 'reserve', description: '<mark>other</mark>' },
      { id: 'hidden', description: '<mark>hidden-mark</mark>' },
      { id: 'plain', description: '<mark>other</mark>' },
    ],
    locales: {
      defaultLocale: 'zh-CN',
      bundles: {
        'zh-CN': {
          skill: { reserve: { description: '<mark> pack:slow </mark><mark>pack:slow</mark><mark>missing</mark>' } },
        },
      },
    },
    marks: ['pack:slow', 'other', 'hidden-mark'].map(id => ({
      id,
      presentation: { icon: `https://reserve.test/${id}.png` },
    })),
  } as unknown as NonNullable<Parameters<typeof mediaEnvironment>[0]>
  const release = registerMediaEnvironment(catalog, 'reserve-marks', [])
  const pending = Promise.withResolvers<Response>()
  const fetcher = vi.fn(() => pending.promise)
  vi.stubGlobal('fetch', fetcher)
  const preloader = createMediaPreloader('当前对战')
  const settings = { battleRenderer: 'image', background: 'random', battleMusic: 'random' }
  try {
    preloader.update(catalog, [{ species: 'pet', deferSprite: true, skills: ['reserve'] }], settings)
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    expect(fetcher).toHaveBeenCalledWith(
      'https://reserve.test/pack:slow.png',
      expect.objectContaining({ priority: 'low' }),
    )
    expect(await preloader.ready).toBe(0)
    pending.resolve(new Response(null, { status: 503 }))
    preloader.update(catalog, [{ species: 'pet', skills: ['plain'], marks: ['other'] }], settings)
    expect(await preloader.ready).toBe(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher).toHaveBeenLastCalledWith(
      'https://reserve.test/other.png',
      expect.objectContaining({ priority: 'high' }),
    )
  } finally {
    preloader.stop()
    release()
  }
})

it('reports the team ready before its skill VFX and keeps the VFX bytes for playback', async () => {
  const vfx = 'https://cdn.test/vfx/hit.swf'
  const swf = new Uint8Array([70, 87, 83, 9, 8, 0, 0, 0])
  const catalog = {
    species: [],
    marks: [],
    skills: [{ id: 'hit', presentation: { sfx: 'https://cdn.test/hit.mp3', vfx } }],
  } as unknown as Parameters<typeof mediaEnvironment>[0] & object
  registerMediaEnvironment(catalog, 'vfx', [])
  const environment = mediaEnvironment(catalog)
  const effect = Promise.withResolvers<Response>()
  const fetcher = vi.fn((address: string) =>
    address === vfx ? effect.promise : Promise.resolve(new Response(Uint8Array.of(73, 68, 51))),
  )
  vi.stubGlobal('fetch', fetcher)
  const preloader = createMediaPreloader('当前对战')
  try {
    preloader.update(catalog, [{ species: 'pet', skills: ['hit'] }], {
      battleRenderer: 'seer2-swf',
      background: 'random',
      battleMusic: 'random',
    })
    expect(await preloader.ready).toBe(0)
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledWith(vfx, expect.anything()))
    expect(peekMediaBytes(vfx, 'swf', environment)).toBeUndefined()
    effect.resolve(new Response(swf))
    await vi.waitFor(() => expect(peekMediaBytes(vfx, 'swf', environment)).toEqual(swf))
  } finally {
    preloader.stop()
  }
})

it('only counts a stalled reserve portrait toward readiness after the pet switches in', async () => {
  const portrait = 'https://cdn.test/reserve.png'
  const catalog = {
    marks: [],
    skills: [],
    species: [{ id: 'reserve', presentation: { portrait } }],
  } as unknown as Parameters<typeof mediaEnvironment>[0] & object
  const release = registerMediaEnvironment(catalog, 'reserve', [])
  const image = Promise.withResolvers<Response>()
  const fetcher = vi.fn(() => image.promise)
  vi.stubGlobal('fetch', fetcher)
  const preloader = createMediaPreloader('当前对战')
  const settings = { battleRenderer: 'image', background: 'random', battleMusic: 'random' }
  try {
    preloader.update(catalog, [{ species: 'reserve', deferSprite: true }], settings)
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledWith(portrait, expect.objectContaining({ priority: 'low' })))
    expect(await preloader.ready).toBe(0)
    preloader.update(catalog, [{ species: 'reserve', deferSprite: false }], settings)
    image.resolve(new Response(null, { status: 504 }))
    expect(await preloader.ready).toBe(1)
  } finally {
    preloader.stop()
    release()
  }
})

it('reports the team ready after its static images and loads pet movies afterwards at low priority', async () => {
  const movie = 'https://cdn.test/pet/movie.swf'
  const fallback = 'https://cdn.test/pet/fallback.png'
  const catalog = {
    marks: [],
    skills: [],
    species: [
      {
        id: 'pet',
        presentation: { battle: { renderer: 'seer2-swf', source: movie, fallback }, cry: 'https://cdn.test/pet/cry' },
      },
    ],
  } as unknown as Parameters<typeof mediaEnvironment>[0] & object
  registerMediaEnvironment(catalog, 'deferred-movie', [])
  const image = Promise.withResolvers<Response>()
  const reads = new Map<string, RequestInit>()
  const fetcher = vi.fn((address: string, init: RequestInit) => {
    reads.set(address, init)
    return address === fallback ? image.promise : new Promise<Response>(() => {})
  })
  vi.stubGlobal('fetch', fetcher)
  const preloader = createMediaPreloader('当前对战')
  try {
    preloader.update(catalog, [{ species: 'pet' }], {
      battleRenderer: 'seer2-swf',
      background: 'random',
      battleMusic: 'random',
    })
    await vi.waitFor(() => expect(reads.has(fallback)).toBe(true))
    expect(reads.get(fallback)?.priority).toBe('high')
    expect(reads.has(movie)).toBe(false)
    const png = new Uint8Array(24)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    png.set([73, 72, 68, 82], 12)
    png[19] = png[23] = 1
    image.resolve(new Response(png))
    expect(await preloader.ready).toBe(0)
    await vi.waitFor(() => expect(reads.get(movie)?.priority).toBe('low'))
  } finally {
    preloader.stop()
  }
})

it('validates during preload, retries corrected content and plays the warmed bytes without another fetch', async () => {
  const address = 'https://cdn.test/extensionless-sound'
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response('not audio'))
    .mockResolvedValueOnce(new Response('OggS123'))
  vi.stubGlobal('fetch', fetcher)
  const signal = new AbortController().signal
  const items = [{ url: address, kind: 'audio' as const }]
  expect(await preloadMedia(items, mediaEnvironment(), signal)).toBe(1)
  expect(await preloadMedia(items, mediaEnvironment(), signal)).toBe(0)
  expect((await loadMedia('audio', address, signal)).type).toBe('audio/ogg')
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(await preloadMedia([...items, { url: address, kind: 'image' }], mediaEnvironment(), signal)).toBe(1)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('shares active draft reads, checks declared hashes and reads fresh bytes after an edit', async () => {
  const bytes = Uint8Array.of(73, 68, 51)
  const read = vi.fn(async () => bytes)
  const source = { scope: 'draft', url: 'sounds/sample', revision: 1, sha256: sha256Hex(bytes), read }
  const controller = new AbortController()
  const signal = new AbortController().signal
  const first = loadMedia('audio', source, controller.signal)
  const second = loadMedia('audio', source, signal)
  controller.abort()
  await expect(first).rejects.toThrow()
  expect((await second).type).toBe('audio/mpeg')
  expect(read).toHaveBeenCalledOnce()
  bytes.fill(0)
  await expect(loadMedia('audio', source, signal)).rejects.toThrow('清单')
  await expect(loadMedia('audio', { ...source, revision: 2, sha256: undefined }, signal)).rejects.toThrow('音频格式')
  expect(read).toHaveBeenCalledTimes(3)
})

it('uses pinned base URLs by role, accepts old IDs and lets the active environment supply a replacement', async () => {
  const catalog = { species: [], marks: [], skills: [] }
  const role = 'element:Water'
  const legacyId = 'builtin-6a1645184b15'
  try {
    registerMediaEnvironment(catalog, 'default-ui', [])
    setServerContentText(catalog)
    const baseUrl = 'https://seer2-resource.yuuinih.com/png/petElementIcon/3.png'
    setBaseBattleUi([{ id: legacyId, source: baseUrl, tags: ['battle-ui:' + role], sha256: '1'.repeat(64) }])
    expect(battleUiUrl(role)).toBe(baseUrl)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('incorrect CDN bytes')),
    )
    await expect(readMediaBytes(baseUrl)).rejects.toThrow('清单')
    const original = { id: legacyId, source: 'https://older-server.test/element-water' }
    registerMediaEnvironment(catalog, 'legacy-ui', [original])
    expect(battleUiUrl(role)).toBe(original.source)
    const replacement = { id: 'mod:water', tags: ['battle-ui:element:Water'], source: 'https://mod.test/element-water' }
    registerMediaEnvironment(catalog, 'custom-ui', [replacement, { ...original, tags: replacement.tags }])
    expect(battleUiUrl(role)).toBe(replacement.source)
  } finally {
    setBaseBattleUi([])
    setServerContentText(null)
  }
})

it('ramps up on downloads, backs off once per burst and recovers while the sweep is running', async () => {
  const { environment, release } = env('adaptive', [])
  const items = Array.from({ length: 90 }, (_, i) => ({ url: 'https://cdn.test/adaptive/' + i }))
  vi.stubGlobal('fetch', async () => new Response('cached'))
  await readMediaBytes(items[0]!.url, { environment })

  vi.useFakeTimers()
  const controller = new AbortController()
  const requests: ((response: Response) => void)[] = []
  vi.stubGlobal('fetch', () => new Promise<Response>(resolve => requests.push(resolve)))
  async function complete(count: number, status = 200) {
    expect(requests).toHaveLength(count)
    for (const reply of requests.splice(0)) reply(new Response('media', { status }))
    await vi.advanceTimersByTimeAsync(0)
  }
  const done = preloadMedia(items, environment, controller.signal, { background: true })
  try {
    await vi.advanceTimersByTimeAsync(0)
    // The first item was already in memory. It must not increase the download limit.
    for (let n = 1; n <= 8; n++) await complete(n)
    await complete(8, 404)
    await complete(8, 429)
    await complete(4, 503)
    await complete(2, 408)
    await complete(1)
    expect(requests).toHaveLength(2)
    controller.abort()
    await done
    expect(requests).toHaveLength(2)
  } finally {
    controller.abort()
    vi.useRealTimers()
    release()
  }
})

it.each(['manual', 'fixed'] as const)('respects the %s concurrency ceiling across a full batch', async mode => {
  const { environment, release } = env(mode, [])
  const manual = mode === 'manual'
  if (manual) mockBrowserCache()
  else distribution.workers = 3
  const items = Array.from({ length: 150 }, (_, i) => ({ url: `https://cdn.test/${mode}/${i}` }))
  let active = 0,
    peak = 0
  vi.useFakeTimers()
  vi.stubGlobal('fetch', async () => {
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 10))
    active--
    return new Response('media')
  })
  try {
    const done = preloadMedia(
      items,
      environment,
      new AbortController().signal,
      manual ? { save: vi.fn() } : { background: true },
    )
    await vi.runAllTimersAsync()
    expect(await done).toBe(0)
    expect(peak).toBe(manual ? 16 : 3)
  } finally {
    delete distribution.workers
    vi.useRealTimers()
    release()
  }
})

it('resumes skipped environment assets after a temporary origin outage', async () => {
  class LegacyURL extends URL {}
  Object.defineProperty(LegacyURL, 'canParse', { value: undefined })
  vi.stubGlobal('URL', LegacyURL)
  const before = new Set(mediaPreloadBatches.value.map(batch => batch.id))
  const content = { species: [], skills: [], marks: [] }
  const resources = Array.from({ length: 33 }, (_, i) => ({ id: 'item-' + i, source: 'https://cdn.test/outage/' + i }))
  const release = registerMediaEnvironment(content, 'outage', resources)
  const requested = new Set<string>()
  let failures = 6
  vi.stubGlobal('fetch', async (url: string) => {
    if (failures-- > 0) throw new TypeError('Failed to fetch')
    requested.add(url)
    return new Response('ok')
  })
  const app = createMediaPreloader('环境全量预载', 'environment')
  try {
    app.update(content, [], { battleRenderer: 'image', background: 'random', battleMusic: 'random' })
    expect(await app.ready).toBe(0)
    expect(mediaPreloadBatches.value.filter(batch => !before.has(batch.id))).toMatchObject([
      { completed: 33, total: 33, failed: 0 },
    ])
    expect(requested.size).toBe(resources.length)
  } finally {
    app.stop()
    release()
  }
})

it('continues past a block of missing files on an otherwise healthy media host', async () => {
  const assets = Array.from({ length: 33 }, (_, i) => ({ url: 'https://cdn.test/block/' + i }))
  const { environment, release } = env('block', [])
  vi.useFakeTimers()
  vi.stubGlobal('fetch', async (url: string) =>
    Number(url.split('/').pop()) < 25 ? new Response(null, { status: 404 }) : new Response('ok'),
  )
  try {
    const done = preloadMedia(assets, environment, new AbortController().signal, { background: true, retry: true })
    await vi.runAllTimersAsync()
    expect(mediaPreloadBatches.value[0]).toMatchObject({ completed: 33, total: 33, failed: 25 })
    expect(await done).toBe(25)
  } finally {
    vi.useRealTimers()
    release()
  }
})

it('automatically resumes Toy transfers after the CDN recovers without an online event', async () => {
  vi.useFakeTimers()
  distribution.autoRetry = true
  const { environment, release } = env('automatic', [])
  const controller = new AbortController()
  let offline = true
  const fetcher = vi.fn(async () => (offline ? new Response(null, { status: 503 }) : new Response('ok')))
  vi.stubGlobal('fetch', fetcher)
  try {
    const done = preloadMedia([{ url: 'https://cdn.test/automatic' }], environment, controller.signal, {
      background: true,
      retry: true,
    })
    await vi.advanceTimersByTimeAsync(7000)
    expect(await done).toBe(1)
    expect(fetcher).toHaveBeenCalledTimes(4)
    offline = false
    await vi.advanceTimersByTimeAsync(15000)
    expect(fetcher).toHaveBeenCalledTimes(5)
    expect(mediaPreloadBatches.value[0]).toMatchObject({ state: 'finished', completed: 1, failed: 0 })
    await vi.advanceTimersByTimeAsync(300000)
    expect(fetcher).toHaveBeenCalledTimes(5)
  } finally {
    controller.abort()
    delete distribution.autoRetry
    vi.useRealTimers()
    release()
  }
})

it('reads registered Electron expedition item images only from the matching bundled path', async () => {
  vi.stubGlobal('location', new URL('arcadia-client://app/index.html'))
  const bytes = Uint8Array.of(91, 92, 93)
  const sha256 = sha256Hex(bytes)
  const path = 'arcadia-client://app/expedition/assets/' + sha256 + '/200011.webp'
  const request = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', request)
  await expect(readMediaBytes(path)).rejects.toThrow('资源地址无效')
  for (const source of [path + '?x', path.replace('//app/', '//other/'), path.replace(sha256, 'a'.repeat(64)), path]) {
    const media = registerPackageMedia('expedition-assets', [{ id: 'item', kind: 'file', source, sha256 }])
    try {
      const read = readMediaBytes(media.urls.get('item')!)
      if (source === path) expect(await read).toEqual(bytes)
      else await expect(read).rejects.toThrow('资源地址无效')
    } finally {
      media.release()
    }
  }
  expect(request).toHaveBeenCalledTimes(1)
})
