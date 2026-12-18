import { readSwfRuntime } from './assets'
import { playbackFiles } from './playbackFiles'

export interface BundledMovie extends HTMLElement {
  ruffle(): { load(options: object): Promise<void>; resume(): void; suspend(): void }
  getAvailableStates?(): string[]
  setState(state: string): void
  setClip?(state: string, clip: string): void
  armEffect?(url: string): void
  clearEffect?(): void
}
interface Runtime {
  createPlayer(): BundledMovie
}

let runtime: Promise<Runtime> | undefined

// Use the same verified entry, core and WASM bytes as the isolated player.
// Ruffle dynamically loads both dependencies. Pin those loads to the verified buffers.
async function install() {
  const files = await readSwfRuntime(new AbortController().signal, 'playback')
  const [entry, core, wasm] = playbackFiles()
  const needle = '"core.ruffle."+{110:"16d61072ac7fdc4d5013",993:"994eeef0a471a88cd0e3"}[e]+".js"'
  const wasmRef = 'a.p+"' + wasm + '"'
  const source = new TextDecoder().decode(files[entry])
  if (!source.includes(needle) || !source.includes(wasmRef)) throw Error('Unsupported bundled Ruffle build')
  const host = window as Window & { RufflePlayer?: { config: object; newest?(): Runtime } }
  if (host.RufflePlayer) throw Error('Unexpected player runtime')
  const coreUrl = URL.createObjectURL(new Blob([files[core]], { type: 'text/javascript' }))
  const wasmUrl = URL.createObjectURL(new Blob([files[wasm]], { type: 'application/wasm' }))
  const script = document.createElement('script')
  try {
    host.RufflePlayer = { config: { publicPath: '', polyfills: false } }
    script.textContent = source.replace(needle, JSON.stringify(coreUrl)).replace(wasmRef, JSON.stringify(wasmUrl))
    document.head.append(script)
    const player = host.RufflePlayer.newest?.()
    if (!player) throw Error('Bundled Ruffle failed to initialize')
    // Runtime and its lazy dependencies live for the document, independent of individual sprites.
    return player
  } catch (error) {
    delete host.RufflePlayer
    URL.revokeObjectURL(coreUrl)
    URL.revokeObjectURL(wasmUrl)
    throw error
  } finally {
    script.remove()
  }
}

export function loadBundledRuffle() {
  return (runtime ??= install().catch(error => {
    runtime = undefined
    throw error
  }))
}
