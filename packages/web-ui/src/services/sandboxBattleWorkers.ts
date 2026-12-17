import BattleWorker from '@arcadia-eternity/battle/sandbox/worker?worker'
import { BattleWorkerManager } from '@arcadia-eternity/battle/sandbox'
import { parseBattleWorkerPolicy } from '@/config/battleWorkers'

const policy = parseBattleWorkerPolicy(import.meta.env)
let manager: BattleWorkerManager | undefined

// A bundled worker needs its own pool. The caller owns and disposes that pool.
export function createBrowserBattleWorkers(create: () => Worker): BattleWorkerManager {
  return new BattleWorkerManager(() => {
    const worker = create()
    return {
      endpoint: worker,
      terminate: () => worker.terminate(),
      onFailure(handler) {
        const error = (event: ErrorEvent) => handler(event.message || '对战运行失败')
        const messageError = () => handler('对战消息无法读取')
        worker.addEventListener('error', error)
        worker.addEventListener('messageerror', messageError)
        return () => {
          worker.removeEventListener('error', error)
          worker.removeEventListener('messageerror', messageError)
        }
      },
    }
  }, policy)
}
export function getBattleWorkers(): BattleWorkerManager {
  return (manager ??= createBrowserBattleWorkers(() => new BattleWorker()))
}
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => {
    const previous = manager
    manager = undefined
    void previous?.dispose()
  })
