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

function fixture() {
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
  vi.spyOn(adapter, 'prefersCanvas').mockReturnValue(true)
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
  return { system, player, layer, urls, install, send, events }
}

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
