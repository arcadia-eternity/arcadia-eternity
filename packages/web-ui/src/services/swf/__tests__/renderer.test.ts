import { Blob } from 'node:buffer'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import playerDocument from '../../../../public/swf-player.html?raw'
import { installedRuffleBytes } from './runtimeFixture'

const script = new DOMParser().parseFromString(playerDocument, 'text/html').querySelector('script')!.textContent
const hardware = async () => ({ info: { isFallbackAdapter: false } })

async function loadPlayer(requestAdapter: () => Promise<unknown>, preferCanvas = false, changeCore = false) {
  const runtime = Object.fromEntries(
    Object.keys(__RUFFLE_RUNTIME_SHA256__).map(name => [
      name,
      name.endsWith('.wasm') || (changeCore && name.startsWith('core.'))
        ? new ArrayBuffer(8)
        : installedRuffleBytes(`https://fixture.test/${name}`).buffer,
    ]),
  )
  const blobs: Blob[] = []
  const load = vi.fn()
  const player = Object.assign(document.createElement('div'), {
    ruffle: () => ({ load }),
    getAvailableStates: () => ['待机'],
  })
  const frame = new EventTarget()
  const doc = document.implementation.createHTMLDocument()
  doc.body.id = 'player'
  doc.head.append = () => {
    Object.assign(frame, { RufflePlayer: { newest: () => ({ createPlayer: () => player }) } })
  }
  runInNewContext(script, {
    window: frame,
    parent: window,
    document: doc,
    navigator: { gpu: { requestAdapter } },
    ArrayBuffer,
    Blob,
    TextDecoder,
    URL: { createObjectURL: (blob: Blob) => `blob:${blobs.push(blob)}`, revokeObjectURL: vi.fn() },
    performance,
    setTimeout,
    clearTimeout,
  })
  const port = { start: vi.fn(), postMessage: vi.fn(), onmessage: vi.fn() }
  frame.dispatchEvent(
    new MessageEvent('message', {
      source: window,
      data: { type: 'arcadia-swf-connect', preferCanvas },
      ports: [port as unknown as MessagePort],
    }),
  )
  const bytes = { container: new ArrayBuffer(8), movie: new ArrayBuffer(8) }
  await port.onmessage({ data: { type: 'load', v: 1, instance: 'test', seq: 1, task: 1, bytes, runtime } })
  expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'ready' }))
  const cores = await Promise.all(blobs.filter(blob => blob.type === 'text/javascript').map(blob => blob.text()))
  return { options: load.mock.calls[0][0], cores }
}

it('prefers WebGPU with transparent compositing in both installed Ruffle cores', async () => {
  const { options, cores } = await loadPlayer(hardware)
  expect(options).toMatchObject({ preferredRenderer: 'webgpu', wmode: 'transparent' })
  expect(cores).toHaveLength(2)
  for (const core of cores) expect(core).toContain('.alphaMode="premultiplied"')
})

it('keeps the SwiftShader canvas preference without requesting WebGPU', async () => {
  const probe = vi.fn(hardware)
  const { options } = await loadPlayer(probe, true)
  expect(options.preferredRenderer).toBe('canvas')
  expect(probe).not.toHaveBeenCalled()
})

it('keeps the default backend when the installed core cannot guarantee transparency', async () => {
  const { options } = await loadPlayer(hardware, false, true)
  expect(options).not.toHaveProperty('preferredRenderer')
})

it('continues loading when the adapter request stalls', async () => {
  vi.useFakeTimers()
  try {
    const pending = loadPlayer(() => new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(1000)
    expect((await pending).options).not.toHaveProperty('preferredRenderer')
  } finally {
    vi.useRealTimers()
  }
})

it.each([
  ['missing', () => Promise.resolve(null)],
  ['software', async () => ({ info: { isFallbackAdapter: true } })],
  ['rejected', () => Promise.reject(new Error('GPU unavailable'))],
] as const)('retains the default renderer for a %s adapter', async (_, probe) => {
  const { options, cores } = await loadPlayer(probe)
  expect(options).not.toHaveProperty('preferredRenderer')
  for (const core of cores) expect(core).not.toContain('.alphaMode="premultiplied"')
})
