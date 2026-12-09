import semver from 'semver'
import { toRaw } from 'vue'
import {
  matchesWorkshopSource,
  parseDependencySpec,
  workshopDependencySpec,
  type WorkshopProject,
} from '@arcadia-eternity/pack-loader/workshop'
import { browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'
import type { ManagedEnvironment, ManagedEnvironmentInstallation } from '@/types/management'
import type { InstalledContentPackage } from '@/types/contentPackages'
import { workshopVersionSource } from '@/types/workshop'
import { workshopError, type WorkshopSource } from '../workshop/workshopSource'
import { revocation } from '../workshop/workshopFormat'

export interface DependencyUpdate {
  project: WorkshopProject
  registry: string
  current: string
  version: string
  // The bundled package has a separate compatibility and activation workflow.
  officialBase: boolean
}

type Ready = Extract<ManagedEnvironmentInstallation, { status: 'ready' }>
export type UpdateInstallation = Pick<Ready, 'environmentId' | 'draftRevision'> & {
  members?: Pick<NonNullable<Ready['members']>[number], 'name' | 'version' | 'direct' | 'resolved'>[]
}

export async function findEnvironmentUpdates(
  environment: ManagedEnvironment,
  installation: UpdateInstallation,
  workshop: WorkshopSource,
  base: InstalledContentPackage | undefined,
  checkOfficial: (id: string) => Promise<unknown>,
  signal: AbortSignal,
) {
  const updates: DependencyUpdate[] = []
  const errors: string[] = []
  const checked = new Set<string>()
  const members = installation.members?.filter(member => member.direct && semver.valid(member.version)) ?? []
  if (
    environment.builtin ||
    installation.draftRevision !== environment.revision ||
    installation.environmentId !== environment.document.id ||
    !members.length
  )
    return { updates, errors }
  for (const registry of await workshop.registries()) {
    signal.throwIfAborted()
    try {
      const view = await workshop.view(registry.id, true)
      if (view.freshness !== 'fresh') throw new Error('索引未刷新')
      for (const project of view.projects) {
        signal.throwIfAborted()
        const member = members.find(item => item.name === project.name)
        if (
          project.kind === 'skin' ||
          (project.kind !== 'package' && workshop.installTarget !== 'browser') ||
          !member ||
          checked.has(project.name)
        )
          continue
        const spec = parseDependencySpec(environment.document.packages[project.name])
        const officialBase = project.name === '@arcadia-eternity/data-pack-base'
        if (officialBase) {
          if (!registry.official || project.source.type !== 'npm' || !base) continue
        } else if (
          !matchesWorkshopSource(project, member.resolved, {
            version: member.version,
            npmRegistry:
              workshop.installTarget === 'browser' ? browserWorkshopLockRegistry() : readPackageSources().npmRegistry,
          })
        ) {
          // An offline preparation can lock a local copy of the declared npm or Git dependency.
          if (workshop.installTarget === 'browser' || (member.resolved && !member.resolved.startsWith('file:')))
            continue
          if (
            !(project.source.type === 'npm' && spec?.type === 'range') &&
            !(project.source.type === 'git' && spec?.type === 'git' && project.source.url === spec.repository)
          )
            continue
        }
        try {
          let candidates: string[]
          if (officialBase && base) {
            const newer = await checkOfficial(base.id)
            candidates = [typeof newer === 'string' ? newer : base.version, base.version]
          } else {
            candidates = (
              await workshop.versions(registry.id, project.name, workshopVersionSource(project.source))
            ).map(item => item.version)
          }
          const version = candidates.find(
            value =>
              semver.valid(value) &&
              semver.gt(value, member.version) &&
              (!semver.prerelease(value) || semver.prerelease(member.version)) &&
              !revocation(view.revocations, project.name, value),
          )
          if (version) updates.push({ project, registry: registry.id, current: member.version, version, officialBase })
          checked.add(project.name)
        } catch (error) {
          errors.push(`${project.name}：${workshopError(error)}`)
        }
      }
    } catch (error) {
      signal.throwIfAborted()
      errors.push(`${registry.id}：${workshopError(error)}`)
    }
  }
  return { updates, errors }
}

/** Acquire the selected releases before submitting one revision-checked environment change. */
export async function updatedEnvironmentDocument(
  environment: ManagedEnvironment,
  updates: DependencyUpdate[],
  workshop: WorkshopSource,
  bundledVersion?: string,
) {
  const document = structuredClone(toRaw(environment.document))
  for (const { project, registry, version, officialBase } of updates) {
    if (officialBase && bundledVersion !== version) {
      if (!workshop.updateOfficial) throw new Error('此客户端不支持基础包更新')
      await workshop.updateOfficial(version)
    } else {
      await workshop.install({
        action: 'install',
        registry,
        name: project.name,
        version,
        expectedSource: workshopVersionSource(project.source),
      })
    }
    document.packages[project.name] = workshopDependencySpec(project, version)
  }
  document.sources = document.sources.filter(name => !updates.some(update => update.project.name === name))
  return document
}
