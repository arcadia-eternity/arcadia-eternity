import { installedRuffleBytes } from './runtimeFixture'
import { runInNewContext } from 'node:vm'
import { webcrypto } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('discards a completed digest if its last consumer left during verification', async () => {
  const { prepareSwfEntry, readSwfRuntime } = await import('../assets')
  const fetcher = vi.fn(async (url: string) => new Response(installedRuffleBytes(url)))
  vi.stubGlobal('fetch', fetcher)
  const controller = new AbortController()
  const finish = Promise.withResolvers<void>()
  const hashing = Promise.withResolvers<void>()
  const digest = vi.fn(async (algorithm: string, bytes: Uint8Array<ArrayBuffer>) => {
    hashing.resolve()
    await finish.promise
    return webcrypto.subtle.digest(algorithm, bytes)
  })
  vi.stubGlobal('crypto', { subtle: { digest } })
  const loading = readSwfRuntime(controller.signal, 'playback')
  await hashing.promise
  controller.abort()
  await expect(loading).rejects.toThrow()
  finish.resolve()
  await Promise.all(digest.mock.results.map(result => result.value))
  await prepareSwfEntry()
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/ruffle.js'))).toHaveLength(2)
})

it.each([true, false])(
  'loads only the installed core and WASM pair selected by Ruffle (extensions %s)',
  async supported => {
    const { readSwfRuntime } = await import('../assets')
    const validate = vi.spyOn(WebAssembly, 'validate').mockReturnValue(supported)
    const fetcher = vi.fn(async (url: string) => new Response(installedRuffleBytes(url)))
    vi.stubGlobal('fetch', fetcher)
    const runtime = await readSwfRuntime(new AbortController().signal, 'playback')
    expect(Object.keys(runtime)).toEqual(
      supported
        ? ['ruffle.js', 'core.ruffle.16d61072ac7fdc4d5013.js', '172de42e6619eac8f371.wasm']
        : ['ruffle.js', 'core.ruffle.994eeef0a471a88cd0e3.js', '878d548199cddef07035.wasm'],
    )
    expect(fetcher).toHaveBeenCalledTimes(3)
    const source = new TextDecoder().decode(runtime['ruffle.js'])
    if (supported)
      expect(validate.mock.calls.map(([bytes]) => Array.from(bytes as Uint8Array))).toEqual(
        Array.from(source.matchAll(/WebAssembly\.validate\(new Uint8Array\((\[[\d,]+\])\)\)/g), match =>
          JSON.parse(match[1]!),
        ),
      )
  },
)

it('shares player files between lobby warmup and independent players and isolates container copies', async () => {
  const { preloadSwfPlayer, readSwfRuntime, readSwfContainer } = await import('../assets')
  const fetcher = vi.fn(
    async (url: string) => new Response(url.includes('/ruffle/') ? installedRuffleBytes(url) : Uint8Array.of(5, 8)),
  )
  vi.stubGlobal('fetch', fetcher)
  const first = new AbortController()
  const remaining = new AbortController().signal
  const lobby = preloadSwfPlayer(first.signal)
  const cancelled = readSwfContainer(first.signal)
  const left = readSwfContainer(remaining)
  const right = readSwfContainer(remaining)
  const players = Promise.all([readSwfRuntime(remaining), readSwfRuntime(remaining)])
  first.abort()
  await expect(cancelled).rejects.toThrow()
  const [a, b, [runtime1, runtime2]] = await Promise.all([left, right, players])
  await lobby
  expect(fetcher).toHaveBeenCalledTimes(6)
  new Uint8Array(a)[0] = 0
  expect(new Uint8Array(b)[0]).toBe(5)
  expect(Object.keys(runtime1)).toHaveLength(5)
  const { swfRuntimeSnapshot } = await import('../assets')
  expect(swfRuntimeSnapshot()).toMatchObject({
    playbackFilesReady: true,
    cachedRuntimeFiles: 5,
    pending: 0,
    movieContainer: true,
    runtimeBytes: Object.values(runtime1).reduce((sum, bytes) => sum + bytes.byteLength, 0),
  })
  expect(runtime1['ruffle.js']).toBe(runtime2['ruffle.js'])
  await preloadSwfPlayer(remaining)
  expect(fetcher).toHaveBeenCalledTimes(6)
})

it('retries only the failed runtime file and reuses its successful siblings', async () => {
  const { readSwfRuntime } = await import('../assets')
  let fail = true
  const calls = new Map<string, number>()
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    calls.set(url, (calls.get(url) ?? 0) + 1)
    if (url.endsWith('878d548199cddef07035.wasm')) {
      if (fail) {
        fail = false
        return Promise.resolve(new Response('<html>SPA fallback</html>'))
      }
      expect(options.cache).toBe('reload')
    }
    return Promise.resolve(new Response(installedRuffleBytes(url)))
  })
  const signal = new AbortController().signal
  await expect(readSwfRuntime(signal)).rejects.toThrow('878d548199cddef07035.wasm')
  await readSwfRuntime(signal)
  expect([...calls.values()]).toEqual([1, 1, 1, 2, 1])
})

it('reads live resolution overrides in both installed cores without changing native fallback', async () => {
  const { readSwfRuntime } = await import('../assets')
  vi.stubGlobal('fetch', async (url: string) => new Response(installedRuffleBytes(url)))
  const runtime = await readSwfRuntime(new AbortController().signal)
  const cores = Object.keys(runtime).filter(name => name.startsWith('core.'))
  expect(cores).toHaveLength(2)
  for (const name of cores) {
    const source = new TextDecoder().decode(runtime[name])
    const binding = source.match(/__wbg_devicePixelRatio_\w+:(function\(e\){[^}]+})/)?.[1]
    expect(binding).toBeDefined()
    const host = { We: (value: unknown) => value, __arcadiaSwfRatio: 0 }
    const readRatio = runInNewContext(`(${binding})`, host)
    for (const ratio of [1, 0.75, 1.5, 0]) {
      host.__arcadiaSwfRatio = ratio
      expect(readRatio({ devicePixelRatio: 3 })).toBe(ratio || 3)
    }
  }
})

it('loads and reuses the verified playback runtime from the packaged Electron origin', async () => {
  vi.stubGlobal('location', new URL('arcadia-client://app/index.html'))
  const fetcher = vi.fn(async (url: string) => new Response(installedRuffleBytes(url)))
  vi.stubGlobal('fetch', fetcher)
  const { readSwfRuntime, swfRuntimeSnapshot } = await import('../assets')
  const signal = new AbortController().signal
  const first = await readSwfRuntime(signal, 'playback')
  const second = await readSwfRuntime(signal, 'playback')
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(
    Object.keys(first).map(name => 'arcadia-client://app/ruffle/' + name),
  )
  expect(second['ruffle.js']).toBe(first['ruffle.js'])
  expect(swfRuntimeSnapshot()).toMatchObject({ playbackFilesReady: true, cachedRuntimeFiles: 3, hits: 3 })
})
