import { browserWorkerOptions } from './contracts'
import { parentPort, workerData } from 'node:worker_threads'
import { expose } from 'comlink'
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs'
import * as sdk from '../../authoring'
import type { AuthorModule } from './effect-module'
import type { NativeEffectLoader } from './content'
import { nativeFactories } from './native-factories'
import { SandboxBattleWorkerRuntime } from './runtime'
import { setGlobalLogger } from '../engine/logger'
if (!parentPort) throw Error('Battle runtime requires a dedicated Worker')
setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
// A trusted worker owns exactly one environment. Use the captured ESM bytes, never
// a live installation path. Distinct packages with identical text still get distinct modules.
const loadNativeModule: NativeEffectLoader = async artifact => {
  const { packageId, source } = artifact
  const url =
    'data:text/javascript;base64,' + Buffer.from(source).toString('base64') + '#' + encodeURIComponent(packageId)
  const author: AuthorModule = await import(url)
  return nativeFactories(packageId, author)
}

const native = workerData?.effectRuntime === 'native'
// The closed artifact's import shim reads globalThis.sdk. This global exists only in
// the trusted Worker, never on the server thread or in a community Worker.
if (native) Object.defineProperty(globalThis, 'sdk', { value: sdk })
const options = native
  ? { loadNativeModule }
  : workerData?.effectRuntime === 'browser-sandbox'
    ? browserWorkerOptions
    : {}
expose(new SandboxBattleWorkerRuntime(options), nodeEndpoint(parentPort))
