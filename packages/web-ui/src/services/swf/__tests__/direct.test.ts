import { Blob } from 'node:buffer'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { sha256Hex } from '@arcadia-eternity/const'
import { afterEach, expect, it, vi } from 'vitest'
import { createBundledSwfFactory } from '../direct'
import * as runtime from '../bundledRuffle'
import * as adapter from '../adapter'

const container = new Uint8Array(readFileSync(join(import.meta.dirname, '../Timeline.swf'))).buffer
const movie = new Uint8Array([70, 87, 83, 9, 8, 0, 0, 0]).buffer
const digest = sha256Hex(new Uint8Array(movie))
const bytes = { container, movie, timeline: 'team' as const }

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fixture(preferCanvas = true) {
  vi.stubGlobal('Blob', Blob)
  const load = vi.fn(async (_: { parameters: { instanceId: string } }) => {})
  const api = { load, suspend: vi.fn(), resume: vi.fn() }
  const player = Object.assign(document.createElement('div'), {
    ruffle: () => api,
    getAvailableStates: () => ['待机', '必杀', 'unrecognized'],
    setState: vi.fn(),
    armEffect: vi.fn(),
    clearEffect: vi.fn(),
  })
  const install = vi.spyOn(runtime, 'loadBundledRuffle').mockResolvedValue({ createPlayer: () => player })
  vi.spyOn(adapter, 'prefersCanvas').mockReturnValue(preferCanvas)
  const urls = {
    createObjectURL: vi.fn().mockReturnValueOnce('blob:movie').mockReturnValueOnce('blob:vfx'),
    revokeObjectURL: vi.fn(),
  }
  vi.stubGlobal('URL', urls)
  const layer = document.createElement('div')
  const events = vi.fn()
  const allow = new Set([digest])
  const create = createBundledSwfFactory(allow)
  allow.clear()
  const system = create(layer, events)
  const send = (type: string) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          instanceId: load.mock.calls[0][0].parameters.instanceId,
          type,
          state: '必杀',
        },
      }),
    )
  return { system, player, layer, urls, install, send, events, load }
}

it.each([
  [false, 'webgl'],
  [true, 'canvas'],
] as const)('loads the bundled player with preferCanvas=%s using %s', async (preferCanvas, preferredRenderer) => {
  const { system, load } = fixture(preferCanvas)
  await system.load(bytes)
  expect(load).toHaveBeenCalledWith(expect.objectContaining({ preferredRenderer, wmode: 'transparent' }))
  system.dispose()
})

it('isolates unknown bytes and rejects an altered container before loading any trusted player', async () => {
  const { system, install } = fixture()
  const load = vi.fn(async () => ['待机'])
  const create = vi.spyOn(adapter, 'createSwfPlayer').mockReturnValue({
    load,
    setState: vi.fn(),
    stop: vi.fn(),
    getState: vi.fn(),
    dispose: vi.fn(),
    configure: vi.fn(),
  })
  const unknown = { ...bytes, movie: container }
  await system.load(unknown)
  expect(create).toHaveBeenCalledOnce()
  expect(load).toHaveBeenCalledWith(unknown)
  system.dispose()
  const other = createBundledSwfFactory([digest])(document.createElement('div'), vi.fn())
  await expect(other.load({ ...bytes, container: movie })).rejects.toThrow('container')
  expect(install).not.toHaveBeenCalled()
  other.dispose()
})

it('plays only authorized VFX and drops stale or duplicate callbacks after stop and dispose', async () => {
  const { system, player, layer, urls, send, events } = fixture()
  expect(await system.load(bytes)).toEqual(['待机', '必杀'])
  expect(layer.firstChild).toBe(player)
  await system.setState('必杀', container)
  expect(player.armEffect).not.toHaveBeenCalled()
  expect(player.setState).toHaveBeenCalledWith('必杀')
  send('hit')
  send('hit')
  send('animationComplete')
  send('animationComplete')
  expect(events.mock.calls.map(([event]) => event.type)).toEqual(['hit', 'complete'])
  await system.setState('必杀', movie)
  expect(player.armEffect).toHaveBeenCalledWith('blob:vfx')
  system.stop()
  send('hit')
  system.dispose()
  system.dispose()
  send('animationComplete')
  expect(events).toHaveBeenCalledTimes(2)
  expect(layer.childElementCount).toBe(0)
  expect(urls.revokeObjectURL.mock.calls).toEqual([['blob:vfx'], ['blob:movie']])
  await expect(system.load(bytes)).rejects.toThrow()
})

it('does not mount a disposed sprite when shared player initialization finishes late', async () => {
  const { system, install, layer, player } = fixture()
  const ready = Promise.withResolvers<Awaited<ReturnType<typeof runtime.loadBundledRuffle>>>()
  install.mockReturnValue(ready.promise)
  const playback = system.load(bytes)
  await vi.waitFor(() => expect(install).toHaveBeenCalledOnce())
  system.dispose()
  ready.resolve({ createPlayer: () => player })
  await expect(playback).rejects.toThrow()
  expect(layer.childElementCount).toBe(0)
})

function desktopFixture() {
  const fixtureData = fixture()
  vi.stubGlobal('arcadiaSwf', {})
  const isolated = {
    load: vi.fn(async () => ['待机']),
    configure: vi.fn(),
    dispose: vi.fn(),
    setState: vi.fn(),
    getState: vi.fn(),
    stop: vi.fn(),
  }
  const create = vi.spyOn(adapter, 'createSwfPlayer').mockReturnValue(isolated)
  return { ...fixtureData, isolated, create }
}

it('retries desktop startup in isolation with the original placement, bounds and actions', async () => {
  const { system, player, layer, urls, isolated, create } = desktopFixture()
  vi.mocked(player.ruffle().load).mockRejectedValueOnce(Error('renderer unavailable'))
  const bounds = { reverse: true, width: 600, height: 480 }
  system.configure(bounds)
  expect(await system.load(bytes)).toEqual(['待机'])
  expect(create).toHaveBeenCalledOnce()
  expect(layer.childElementCount).toBe(0)
  expect(urls.revokeObjectURL).toHaveBeenCalledWith('blob:movie')
  expect(isolated.load).toHaveBeenCalledWith(bytes)
  expect(isolated.configure).toHaveBeenCalledWith(bounds)
  await system.setState('待机')
  expect(isolated.setState).toHaveBeenCalledWith('待机', undefined, undefined)
  system.dispose()
  expect(isolated.dispose).toHaveBeenCalledOnce()
  expect(urls.revokeObjectURL).toHaveBeenCalledOnce()
})

it('recovers a stalled desktop runtime without mounting its late result', async () => {
  vi.useFakeTimers()
  try {
    const { system, install, player, layer, isolated } = desktopFixture()
    const ready = Promise.withResolvers<Awaited<ReturnType<typeof runtime.loadBundledRuffle>>>()
    install.mockReturnValue(ready.promise)
    const playback = system.load(bytes)
    await vi.waitFor(() => expect(install).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(15_000)
    expect(await playback).toEqual(['待机'])
    ready.resolve({ createPlayer: () => player })
    await Promise.resolve()
    expect(layer.childElementCount).toBe(0)
    expect(isolated.load).toHaveBeenCalledOnce()
    system.dispose()
  } finally {
    vi.useRealTimers()
  }
})

it('never retries invalid containers or cancelled desktop loads', async () => {
  const { system, install, create } = desktopFixture()
  await expect(system.load({ ...bytes, container: movie })).rejects.toThrow('container')
  system.dispose()
  const next = createBundledSwfFactory([digest])(document.createElement('div'), vi.fn())
  install.mockReturnValue(new Promise(() => {}))
  const playback = next.load(bytes)
  await vi.waitFor(() => expect(install).toHaveBeenCalledOnce())
  next.dispose()
  await expect(playback).rejects.toThrow()
  expect(create).not.toHaveBeenCalled()
})
