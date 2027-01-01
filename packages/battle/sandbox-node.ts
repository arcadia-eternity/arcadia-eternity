/// <reference lib="dom" preserve="true" />
import { Worker } from 'node:worker_threads'
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs'
import { BattleWorkerManager, type BattleWorkerPolicy } from './src/sandbox/worker-manager'
/** Static application Worker only. Guest modules arrive as artifact text, never Worker URLs. */
export function createNodeBattleWorkerManager(
  policy?: Partial<BattleWorkerPolicy>,
  effectRuntime: 'sandbox' | 'browser-sandbox' | 'native' = 'sandbox',
): BattleWorkerManager {
  return new BattleWorkerManager(() => {
    const worker = new Worker(new URL('./sandbox-node-worker.js', import.meta.url), { workerData: { effectRuntime } })
    const failureListeners = new Set<(message: string) => void>()
    const notifyFailure = (message: string) => {
      for (const handler of [...failureListeners]) handler(message)
    }
    worker.on('error', error => notifyFailure(error instanceof Error ? error.message : 'Battle Worker failed'))
    worker.on('exit', code => notifyFailure(`Battle Worker exited (${code})`))
    return {
      endpoint: nodeEndpoint(worker),
      terminate: () => worker.terminate(),
      setIdle: idle => {
        if (idle) worker.unref()
        else worker.ref()
      },
      onFailure(handler) {
        failureListeners.add(handler)
        return () => {
          failureListeners.delete(handler)
        }
      },
    }
  }, policy)
}
export {
  BattleWorkerManager,
  WorkerBattleSystem,
  BattleWorkerAdmissionError,
  type BattleWorkerAdmissionReason,
  type BattleWorkerPolicy,
  type BattleWorkerPoolStatus,
} from './src/sandbox/worker-manager'
