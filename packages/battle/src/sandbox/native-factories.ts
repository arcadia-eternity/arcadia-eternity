import { sha256Hex } from '@arcadia-eternity/const'
import { SandboxFault } from './contracts'
import type { NativeEffectLoader } from './content'
import type { AuthorModule } from './effect-module'
import type { SandboxEnvironment } from './runtime'

/** A host-owned build manifest. Factories are static imports, never evaluated environment sources. */
export interface BundledEffects {
  readonly environmentSha256: string
  readonly factories: ReadonlyMap<string, AuthorModule>
}

/** Hash the exact published JSON, including data, revision, package order, roles and SDK artifacts. */
export function environmentDigest(environment: SandboxEnvironment) {
  return sha256Hex(JSON.stringify(environment))
}

export function bundledLoader(environment: SandboxEnvironment, bundle: BundledEffects): NativeEffectLoader {
  if (
    environmentDigest(environment) !== bundle.environmentSha256 ||
    bundle.factories.size !== environment.modules.length
  )
    throw new SandboxFault('permission', 'battle', 'Bundled environment mismatch')
  const modules = new Map(
    environment.modules.map(({ artifact: { packageId } }) => {
      const author = bundle.factories.get(packageId)
      if (!author) throw new SandboxFault('permission', packageId, 'Missing bundled factories')
      return [packageId, nativeFactories(packageId, author)] as const
    }),
  )
  return async ({ packageId }) => modules.get(packageId)!
}

export function nativeFactories(packageId: string, author: AuthorModule): Awaited<ReturnType<NativeEffectLoader>> {
  if (typeof author.createEffects !== 'function' && typeof author.createCatalog !== 'function')
    throw new SandboxFault('artifact', packageId, 'Missing effect factories')
  return {
    createCatalog(marks) {
      if (!author.createCatalog) throw new SandboxFault('artifact', packageId, 'Missing createCatalog')
      const catalog = author.createCatalog(marks)
      if (
        !(catalog?.effects instanceof Map) ||
        !(catalog.parameters instanceof Map) ||
        catalog.effects.size > 5000 ||
        catalog.parameters.size > 5000
      )
        throw new SandboxFault('artifact', packageId, 'Invalid effect catalog')
      return catalog
    },
    createEffects(context) {
      const exports = author.createEffects ? author.createEffects(context) : []
      if (!Array.isArray(exports) || exports.length > 5000)
        throw new SandboxFault('artifact', packageId, 'Invalid effect exports')
      return exports
    },
  }
}
