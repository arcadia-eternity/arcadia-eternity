import { effectSdkApiVersion } from '@arcadia-eternity/const'
import type { CodeEffectModule } from '../engine/content/effect-sdk'

/** Compiled ESM with a closed dependency graph. Only the executing host chooses how to load it. */
export interface EffectModuleArtifact {
  readonly format: 'arcadia.effect-module'
  readonly version: 1
  readonly sdkApi: typeof effectSdkApiVersion
  readonly packageId: string
  readonly source: string
}
export const sandboxPolicy = Object.freeze({
  memoryBytes: 192 * 1024 * 1024,
  wasmBytes: 256 * 1024 * 1024,
  stackBytes: 512 * 1024,
  prepareMs: 15_000,
  callMs: 2_000,
  callsPerRoot: 100_000,
  callsPerSession: 10_000_000,
  retainedObjects: 100_000,
  sourceBytes: 4 * 1024 * 1024,
  packagesPerBattle: 32,
  outputBytes: 4 * 1024 * 1024,
})
export const browserSandboxPolicy = Object.freeze({ ...sandboxPolicy, callMs: 4_000 })
export const browserSandboxStartup = Object.freeze({ catalogMs: 40_000, initializeMs: 60_000 })
export const browserWorkerOptions = Object.freeze({
  catalogMs: browserSandboxStartup.catalogMs,
  policy: browserSandboxPolicy,
})
export type SandboxPolicy = { readonly [K in keyof typeof sandboxPolicy]: number }
export type SandboxFaultCode = 'artifact' | 'execution' | 'permission' | 'budget' | 'disposed' | 'worker'
export class SandboxFault extends Error {
  readonly name = 'SandboxFault'
  constructor(
    readonly code: SandboxFaultCode,
    readonly packageId: string,
    message: string,
  ) {
    super(`${packageId}: ${message.slice(0, 1000)}`)
  }
}
export function validateEffectArtifacts(artifacts: readonly EffectModuleArtifact[], policy: SandboxPolicy) {
  if (!Array.isArray(artifacts) || !artifacts.length || artifacts.length > policy.packagesPerBattle)
    throw new SandboxFault('artifact', 'module', 'Invalid effect module group')
  const names = new Set<string>()
  for (const artifact of artifacts) {
    if (
      !artifact ||
      artifact.format !== 'arcadia.effect-module' ||
      artifact.version !== 1 ||
      artifact.sdkApi !== effectSdkApiVersion ||
      typeof artifact.packageId !== 'string' ||
      !artifact.packageId.length ||
      artifact.packageId.length > 200 ||
      typeof artifact.source !== 'string' ||
      new TextEncoder().encode(artifact.source).byteLength > policy.sourceBytes
    )
      throw new SandboxFault('artifact', 'module', 'Invalid effect artifact')
    if (names.has(artifact.packageId)) throw new SandboxFault('artifact', artifact.packageId, 'Duplicate package')
    names.add(artifact.packageId)
  }
}

export interface PreparedEffectModule extends CodeEffectModule {
  readonly packageId: string
  readonly state: 'ready' | 'faulted' | 'disposed'
  /** Lease prepared logic to a battle session; concurrent leases share the immutable definitions. */
  beginSession(maxConcurrentSessions?: number): void
  /** Release battle bridge references after native subscriptions and entities clean up. */
  endSession(): void
  assertHealthy(): void
  dispose(): void
}
export interface EffectExecutor {
  prepare(artifact: EffectModuleArtifact): Promise<PreparedEffectModule>
}
