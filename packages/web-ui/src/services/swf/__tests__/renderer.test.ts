import { Blob } from 'node:buffer'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import playerDocument from '../swf-player.html?raw'
import { installedRuffleBytes } from './runtimeFixture'

const script = new DOMParser().parseFromString(playerDocument, 'text/html').querySelector('script')!.textContent

async function loadPlayer(preferCanvas: boolean) {
  const requestAdapter = vi.fn()
  const runtime = Object.fromEntries(
    Object.keys(__RUFFLE_RUNTIME_SHA256__).map(name => [
      name,
      name.endsWith('.wasm') ? new ArrayBuffer(8) : installedRuffleBytes(`https://fixture.test/${name}`).buffer,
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
  expect(requestAdapter).not.toHaveBeenCalled()
  return load.mock.calls[0][0]
}

it.each([
  [false, 'webgl'],
  [true, 'canvas'],
] as const)('loads the isolated player with preferCanvas=%s using %s', async (preferCanvas, preferredRenderer) => {
  expect(await loadPlayer(preferCanvas)).toMatchObject({ preferredRenderer, wmode: 'transparent' })
})
