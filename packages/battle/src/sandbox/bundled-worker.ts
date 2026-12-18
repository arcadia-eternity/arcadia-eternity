import { expose } from 'comlink'
import { setGlobalLogger } from '../engine/logger'
import type { BundledEffects } from './native-factories'
import { SandboxBattleWorkerRuntime } from './runtime'

/** Call only in a dedicated application Worker with its own build-time imports. */
export function exposeBundledBattleWorker(bundle: BundledEffects) {
  setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
  expose(new SandboxBattleWorkerRuntime({ bundle }))
}
