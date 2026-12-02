import { parseExactPackageSpec } from '@arcadia-eternity/pack-loader/workshop'
import type { ManagedEnvironmentDocument } from '@arcadia-eternity/protocol'

export interface PackageEnvironmentTarget {
  id: string
  name: string
  revision: string | null
}

/** Use the source selected in the library when declaring a package in an environment. */
export function libraryDependencySpec(pkg: {
  name: string
  version: string
  source?: { kind: string; spec?: string }
}) {
  const parsed = pkg.source?.kind === 'npm' ? parseExactPackageSpec(pkg.source.spec) : undefined
  return parsed?.name === pkg.name && parsed.version === pkg.version ? (parsed.source ?? pkg.version) : pkg.version
}

export function packageJoinRequest(
  target: PackageEnvironmentTarget,
  pkg: Parameters<typeof libraryDependencySpec>[0],
  seed?: ManagedEnvironmentDocument,
) {
  const version = libraryDependencySpec(pkg)
  if (target.revision !== null)
    return {
      action: 'add-package',
      environmentId: target.id,
      expectedRevision: target.revision,
      name: pkg.name,
      version,
    }
  if (!seed) throw new Error('找不到内置基础环境')
  return {
    action: 'apply',
    copyFrom: seed.id,
    expectedRevision: null,
    document: {
      ...seed,
      id: target.id,
      name: target.name,
      packages: { ...seed.packages, [pkg.name]: version },
      sources: seed.sources.filter(name => name !== pkg.name),
    },
  }
}
