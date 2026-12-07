import { expose } from 'comlink'
import { browserSandboxPolicy, browserSandboxStartup } from './contracts'
import { SandboxBattleWorkerRuntime } from './runtime'
import { setGlobalLogger } from '../engine/logger'
setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
expose(new SandboxBattleWorkerRuntime({ catalogMs: browserSandboxStartup.catalogMs, policy: browserSandboxPolicy }))
