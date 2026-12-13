import { sha256Hex } from '@arcadia-eternity/const'
import { bytesToHex } from '@noble/hashes/utils.js'
import { readTimelineContainer, readBundledSwfContainer, readBundledRuffleFile } from '../resourceTransport'
import { startMediaPreload } from '../mediaPreloadProgress'
import { withPreloadBackoff } from '../mediaPreloadRetry'
import { waitForMediaPriority } from '../mediaPriority'
import { SharedReads } from '../sharedRead'

const runtimeFiles = Object.keys(__RUFFLE_RUNTIME_SHA256__)
const reloadFiles = new Set<string>()

// Only installed player code enters this cache. Content packages and persistent media caches cannot populate it.
const pending = new SharedReads<ArrayBuffer>()
const ready = new Map<string, ArrayBuffer>()
let runtimeBytes = 0
async function readPlayerFile(name: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const hit = ready.get(name)
  if (hit) return hit
  return pending
    .get(name, name, async readSignal => {
      const bytes =
        name === 'timeline'
          ? await readTimelineContainer(readSignal)
          : name === 'container'
            ? await readBundledSwfContainer(readSignal)
            : await readBundledRuffleFile(name, readSignal, reloadFiles.has(name) ? 'reload' : 'default')
      readSignal.throwIfAborted()
      if (name !== 'container' && name !== 'timeline') {
        const digest = globalThis.crypto?.subtle
          ? bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
          : sha256Hex(bytes)
        readSignal.throwIfAborted()
        if (digest !== __RUFFLE_RUNTIME_SHA256__[name]) {
          reloadFiles.add(name)
          throw new Error(`Bundled Ruffle file ${name} does not match this client build`)
        }
        if (runtimeBytes + bytes.byteLength > 64 * 1024 * 1024) throw new Error('Bundled runtime exceeds limit')
        runtimeBytes += bytes.byteLength
      }
      ready.set(name, bytes.buffer)
      reloadFiles.delete(name)
      return bytes.buffer
    })
    .join(signal)
}

export async function prepareSwfEntry() {
  if (!hasNativePlayer()) await readPlayerFile('ruffle.js', new AbortController().signal)
}

export const hasNativePlayer = () => 'arcadiaSwf' in window && !!window.arcadiaSwf

export async function readSwfContainer(signal: AbortSignal, timeline = false) {
  return (await readPlayerFile(timeline ? 'timeline' : 'container', signal)).slice(0)
}

function playbackFiles() {
  const probes = [
    [
      0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 10, 14, 1, 12, 0, 65, 0, 65, 0, 65, 0,
      252, 10, 0, 0, 11,
    ],
    [0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 7, 1, 5, 0, 208, 112, 26, 11],
    [0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 12, 1, 10, 0, 67, 0, 0, 0, 0, 252, 0, 26, 11],
    [0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 65, 0, 192, 26, 11],
    [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11],
  ]
  return probes.every(probe => WebAssembly.validate(Uint8Array.from(probe)))
    ? ['ruffle.js', 'core.ruffle.16d61072ac7fdc4d5013.js', '172de42e6619eac8f371.wasm']
    : ['ruffle.js', 'core.ruffle.994eeef0a471a88cd0e3.js', '878d548199cddef07035.wasm']
}

export async function readSwfRuntime(signal: AbortSignal, mode: 'playback' | 'complete' = 'complete') {
  const files = mode === 'playback' ? playbackFiles() : runtimeFiles
  // The adapter posts a structured clone to each player without transferring these retained buffers.
  return Object.fromEntries(
    await Promise.all(files.map(async name => [name, await readPlayerFile(name, signal)] as const)),
  )
}

export async function preloadSwfPlayer(signal: AbortSignal, timeline = false) {
  await withPreloadBackoff(signal, async () => {
    await waitForMediaPriority('deferred', signal)
    if (signal.aborted) return 0
    const files = ['container', ...(timeline ? ['timeline'] : []), ...(hasNativePlayer() ? [] : runtimeFiles)].filter(
      name => !ready.has(name),
    )
    if (!files.length) return 0
    const batch = startMediaPreload('动画播放器', files.length, signal)
    try {
      await Promise.all(
        files.map((name, index) =>
          batch.run(index, name === 'container' ? '动画容器' : name, () => readPlayerFile(name, signal)),
        ),
      )
      return batch.failed
    } finally {
      batch.finish()
    }
  })
}
