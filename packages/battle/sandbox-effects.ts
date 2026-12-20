export { ArenaEffectModule } from './src/sandbox/effect-module'
export {
  SandboxFault,
  sandboxPolicy,
  type SandboxPolicy,
  type EffectModuleArtifact,
  type EffectExecutor,
  type PreparedEffectModule,
} from './src/sandbox/contracts'
export type { SandboxEnvironment, SandboxBattleInput } from './src/sandbox/runtime'

export {
  prepareSandboxContent,
  type SandboxContent,
  type HostCatalogExtension,
  type SandboxContentOptions,
} from './src/sandbox/content'
export { environmentDigest, type BundledEffects } from './src/sandbox/native-factories'
export { exposeBundledBattleWorker, exposeHostWorker } from './src/sandbox/bundled-worker'
