import { sha256Hex } from '@arcadia-eternity/const'
import { bytesToHex } from '@noble/hashes/utils.js'
import { readTimelineContainer, readBundledSwfContainer, readBundledRuffleFile } from '../resourceTransport'
import { startMediaPreload } from '../mediaPreloadProgress'
import { withPreloadBackoff } from '../mediaPreloadRetry'
import { waitForMediaPriority } from '../mediaPriority'
import { SharedReads } from '../sharedRead'
import { playbackFiles } from './playbackFiles'
import { bindSwfPixelRatio } from './resolution'

const runtimeFiles = Object.keys(__RUFFLE_RUNTIME_SHA256__)
const reloadFiles = new Set<string>()

// Only installed player code enters this cache. Content packages and persistent media caches cannot populate it.
const pending = new SharedReads<ArrayBuffer>()
const ready = new Map<string, ArrayBuffer>()
let runtimeBytes = 0
let hits = 0
export function swfRuntimeSnapshot() {
  return {
    desktopBridge: hasNativePlayer(),
    cachedRuntimeFiles: runtimeFiles.filter(name => ready.has(name)).length,
    wasm: typeof WebAssembly !== 'undefined',
    playbackFilesReady: typeof WebAssembly !== 'undefined' && playbackFiles().every(name => ready.has(name)),
    runtimeBytes: runtimeFiles.reduce((sum, name) => sum + (ready.get(name)?.byteLength ?? 0), 0),
    hits,
    pending: pending.size,
    integrityRetries: reloadFiles.size,
    movieContainer: ready.has('container'),
    timelineContainer: ready.has('timeline'),
  }
}
async function readPlayerFile(name: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const hit = ready.get(name)
  if (hit) {
    hits++
    return hit
  }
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
      const buffer = name.startsWith('core.ruffle.') ? bindSwfPixelRatio(bytes.buffer) : bytes.buffer
      ready.set(name, buffer)
      reloadFiles.delete(name)
      return buffer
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

export async function readSwfRuntime(signal: AbortSignal, mode: 'playback' | 'complete' = 'complete') {
  const files = mode === 'playback' ? playbackFiles() : runtimeFiles
  // The adapter posts a structured clone to each player without transferring these retained buffers.
  return Object.fromEntries(
    await Promise.all(files.map(async name => [name, await readPlayerFile(name, signal)] as const)),
  )
}

export async function preloadSwfPlayer(signal: AbortSignal, timeline = false) {
  await waitForMediaPriority('deferred', signal)
  if (signal.aborted) return
  const files = ['container', ...(timeline ? ['timeline'] : []), ...(hasNativePlayer() ? [] : runtimeFiles)].filter(
    name => !ready.has(name),
  )
  if (!files.length) return
  const batch = startMediaPreload('动画播放器', files.length, signal)
  try {
    await withPreloadBackoff(signal, async () => {
      const retry = batch.failed > 0
      if (retry) await waitForMediaPriority('deferred', signal)
      await Promise.all(
        files.map((name, index) =>
          retry && !batch.hasFailed(index)
            ? undefined
            : batch.run(index, name === 'container' ? '动画容器' : name, () => readPlayerFile(name, signal)),
        ),
      )
      return batch.failed
    })
  } finally {
    batch.finish()
  }
}
