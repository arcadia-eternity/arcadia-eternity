import type { HostCatalogExtension } from './content'
import { browserWorkerOptions } from './contracts'
import { expose } from 'comlink'
import { setGlobalLogger } from '../engine/logger'
import type { BundledEffects } from './native-factories'
import { SandboxBattleWorkerRuntime } from './runtime'

/** Call only in a dedicated application Worker with its own build-time imports. */
export function exposeBundledBattleWorker(bundle: BundledEffects) {
  exposeHostWorker({ bundle })
}

export function exposeHostWorker(options: { bundle?: BundledEffects; extension?: HostCatalogExtension }) {
  setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
  expose(new SandboxBattleWorkerRuntime({ ...browserWorkerOptions, ...options }))
}
