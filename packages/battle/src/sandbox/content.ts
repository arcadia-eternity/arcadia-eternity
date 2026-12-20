import { prepareSkillParameters, type SkillParameterPolicy } from '@arcadia-eternity/const'
import * as sdk from '../../authoring'
import {
  createContentCatalog,
  type ContentPrototypeData,
  type TrustedEffectFactory,
  type BehaviorCatalogRegistrations,
} from '../engine/content/definition-catalog'
import { ArenaEffectModule } from './effect-module'
import {
  SandboxFault,
  sandboxPolicy,
  validateEffectArtifacts,
  type EffectModuleArtifact,
  type SandboxPolicy,
} from './contracts'
import type { SandboxEnvironment } from './runtime'

import { bundledLoader, type BundledEffects } from './native-factories'

// Set by the host only. Never taken from the environment or session input.
type EffectFactories = Pick<ArenaEffectModule, 'createCatalog' | 'createEffects'>
export type NativeEffectLoader = (artifact: EffectModuleArtifact) => Promise<EffectFactories>
/** Compile-time host registrations. Never transported with a package or battle request. */
export interface HostCatalogExtension {
  readonly revision: string
  readonly policies?: BehaviorCatalogRegistrations['policies']
  readonly actions: NonNullable<BehaviorCatalogRegistrations['actions']>
  extend(data: ContentPrototypeData): ContentPrototypeData
  effects(parent: TrustedEffectFactory): TrustedEffectFactory
}
export interface SandboxContentOptions {
  readonly extension?: HostCatalogExtension
  readonly loadNativeModule?: NativeEffectLoader
  readonly bundle?: BundledEffects
  readonly grouping?: 'package' | 'environment'
  readonly skillParameters?: SkillParameterPolicy
  readonly catalogMs?: number
  readonly policy?: SandboxPolicy
}
/** Prepared immutable logic shared by concurrent native battle sessions. */
export async function prepareSandboxContent(environment: SandboxEnvironment, options: SandboxContentOptions = {}) {
  if (options.grouping !== undefined && !['package', 'environment'].includes(options.grouping))
    throw new SandboxFault('artifact', 'battle', 'Invalid VM grouping')
  if (!Array.isArray(environment.modules) || environment.modules.length > sandboxPolicy.packagesPerBattle)
    throw new SandboxFault('artifact', 'battle', 'Invalid packages')
  // Verify and assemble one private snapshot, even if the caller reuses its input across awaits.
  if (options.bundle) environment = structuredClone(environment)
  const modules: ArenaEffectModule[] = [],
    names = new Set<string>()
  let activeSessions = 0
  let disposed = false
  const healthy = () => {
    if (disposed) throw new SandboxFault('disposed', 'battle', 'Content disposed')
    for (const module of modules) module.assertHealthy()
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    let failure: unknown
    for (const module of modules.splice(0)) {
      try {
        module.dispose()
      } catch (error) {
        failure ??= error
      }
    }
    if (failure) throw failure
  }
  try {
    for (const entry of environment.modules) {
      if (
        names.has(entry.artifact.packageId) ||
        !['catalog', 'behaviors'].includes(entry.role) ||
        typeof entry.namespace !== 'string'
      )
        throw new SandboxFault('artifact', 'battle', 'Duplicate or invalid package')
      names.add(entry.artifact.packageId)
    }
    const grouped = options.grouping === 'environment'
    const nativeModules: EffectFactories[] = []
    if (options.bundle && options.loadNativeModule)
      throw new SandboxFault('permission', 'battle', 'Ambiguous native effect authority')
    const loadNativeModule = options.bundle ? bundledLoader(environment, options.bundle) : options.loadNativeModule
    if (loadNativeModule && environment.modules.length) {
      validateEffectArtifacts(
        environment.modules.map(entry => entry.artifact),
        sandboxPolicy,
      )
      for (const entry of environment.modules) nativeModules.push(await loadNativeModule(entry.artifact))
    } else if (grouped && environment.modules.length)
      modules.push(
        await ArenaEffectModule.prepareGroup(
          environment.modules.map(entry => entry.artifact),
          options.policy,
        ),
      )
    else
      for (const entry of environment.modules)
        modules.push(await ArenaEffectModule.prepare(entry.artifact, options.policy))
    const moduleFor = (index: number) => (loadNativeModule ? nativeModules[index] : modules[grouped ? 0 : index])
    const usedExports = new Set(
      (environment.data.behaviors ?? []).map(
        raw => (raw as { implementation: { exportId: string } }).implementation.exportId,
      ),
    )
    const tuned = await prepareSkillParameters(environment.data, environment.revision, options.skillParameters)
    const createEffects: TrustedEffectFactory = marks => {
      const effects = new Map(),
        parameters = new Map()
      for (const [i, entry] of environment.modules.entries())
        if (entry.role === 'catalog') {
          const catalog = moduleFor(i).createCatalog(marks, entry.artifact.packageId, options.catalogMs)
          for (const [id, effect] of catalog.effects) {
            if (effects.has(id)) throw new SandboxFault('artifact', entry.artifact.packageId, `Duplicate effect ${id}`)
            effects.set(id, effect)
          }
          for (const [id, parameter] of catalog.parameters) parameters.set(id, parameter)
        }
      return { effects, parameters }
    }
    const extension = options.extension
    const content = createContentCatalog(
      extension ? extension.extend(tuned.data) : tuned.data,
      extension ? JSON.stringify([tuned.revision, extension.revision]) : tuned.revision,
      extension ? extension.effects(createEffects) : createEffects,
      ({ marks }) => ({
        actions: extension?.actions,
        policies: extension?.policies,
        nativeExports: environment.modules.flatMap((entry, index) => {
          if (entry.role === 'behaviors' && ![...usedExports].some(id => id.startsWith(`${entry.namespace}:`)))
            return []
          const exports = moduleFor(index).createEffects(
            {
              sdk,
              marks,
              id: local => {
                if (typeof local !== 'string' || !/^[a-zA-Z0-9_./-]+$/.test(local))
                  throw new SandboxFault('artifact', entry.artifact.packageId, 'Invalid local ID')
                return entry.namespace ? `${entry.namespace}:${local}` : local
              },
            },
            entry.artifact.packageId,
          )
          if (entry.role === 'catalog') return exports
          if (!Array.isArray(exports) || exports.length > 5000)
            throw new SandboxFault('artifact', entry.artifact.packageId, 'Expected a bounded array of code effects')
          const seen = new Set<string>()
          for (const effect of exports) {
            if (
              typeof effect?.id !== 'string' ||
              !effect.id.startsWith(`${entry.namespace}:`) ||
              seen.has(effect.id) ||
              !effect.parameters ||
              typeof effect.parameters !== 'object' ||
              (Object.keys(effect.parameters).length > 0 && !usedExports.has(effect.id))
            )
              throw new SandboxFault(
                'artifact',
                entry.artifact.packageId,
                'Unknown, duplicated or incompatible code effect export',
              )
            seen.add(effect.id)
          }
          return exports.filter(effect => usedExports.has(effect.id))
        }),
      }),
    )
    for (const module of modules) module.assertHealthy()
    return {
      content,
      packageCount: environment.modules.length,
      vmCount: modules.length,
      beginSession(maxConcurrentSessions = 1) {
        healthy()
        if (!Number.isSafeInteger(maxConcurrentSessions) || maxConcurrentSessions <= 0)
          throw new SandboxFault('artifact', 'battle', 'Invalid concurrent session limit')
        const started: ArenaEffectModule[] = []
        try {
          for (const module of modules) {
            module.beginSession(maxConcurrentSessions)
            started.push(module)
          }
          activeSessions++
        } catch (error) {
          for (const module of started.reverse()) module.endSession()
          throw error
        }
      },
      endSession() {
        healthy()
        if (!activeSessions) throw new SandboxFault('permission', 'battle', 'Content session is not active')
        for (const module of modules) module.endSession()
        activeSessions--
      },
      assertHealthy: healthy,
      dispose,
    }
  } catch (error) {
    dispose()
    throw error
  }
}
export type SandboxContent = Awaited<ReturnType<typeof prepareSandboxContent>>
