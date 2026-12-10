import { parseExactPackageSpec } from '@arcadia-eternity/pack-loader/workshop'
import type { ManagedEnvironmentDocument } from '@arcadia-eternity/protocol'
import { customAlphabet } from 'nanoid'

export interface PackageEnvironmentTarget {
  id: string
  name: string
  revision: string | null
  copyOnJoin?: boolean
}

const copySuffix = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 16)

export function environmentCopyName(name: string) {
  return name.slice(0, 77).trimEnd() + ' 副本'
}

export function newEnvironmentCopy(source: Pick<PackageEnvironmentTarget, 'id' | 'name'>) {
  const id = source.id.replace(/^workshop:/, '')
  return {
    id: `${id.slice(0, 58)}-copy-${copySuffix()}`,
    name: environmentCopyName(source.name),
    revision: null,
  }
}

export function planPackageJoin(target: PackageEnvironmentTarget, current: PackageEnvironmentTarget = target) {
  if (target.id !== current.id || target.revision !== current.revision) throw new Error('环境已更改，请刷新后重试。')
  if (!current.copyOnJoin) return { destination: current }
  return { destination: newEnvironmentCopy(current), copyFrom: current }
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
  copyFromRevision?: string | null,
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
    ...(copyFromRevision && { copyFromRevision }),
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
