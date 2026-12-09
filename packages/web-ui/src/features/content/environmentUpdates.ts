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
import { workshopVersionSource } from '@/types/workshop'
import { isDesktop } from '@/utils/env'
import { workshopError, type WorkshopSource } from '../workshop/workshopSource'
import { revocation } from '../workshop/workshopFormat'

export interface DependencyUpdate {
  project: WorkshopProject
  registry: string
  current: string
  version: string
  officialBase: boolean
}

type Ready = Extract<ManagedEnvironmentInstallation, { status: 'ready' }>
export type UpdateInstallation = Pick<Ready, 'environmentId' | 'draftRevision'> & {
  members?: Pick<NonNullable<Ready['members']>[number], 'name' | 'version' | 'direct' | 'resolved'>[]
}

export async function newestWorkshopUpdate(
  workshop: WorkshopSource,
  registry: string,
  project: WorkshopProject,
  current: string,
  revoked: (version: string) => boolean = () => false,
) {
  const versions = await workshop.versions(registry, project.name, workshopVersionSource(project.source))
  return versions.find(
    row =>
      !revoked(row.version) &&
      row.updateEligible !== false &&
      semver.valid(row.version) &&
      semver.gt(row.version, current) &&
      (!semver.prerelease(row.version) || semver.prerelease(current)),
  )?.version
}

export async function findEnvironmentUpdates(
  environment: ManagedEnvironment,
  installation: UpdateInstallation,
  workshop: WorkshopSource,
  signal: AbortSignal,
) {
  const updates: DependencyUpdate[] = []
  const errors: string[] = []
  const checked = new Set<string>()
  const members = installation.members?.filter(member => member.direct && semver.valid(member.version)) ?? []
  if (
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
          if (!registry.official || project.source.type !== 'npm') continue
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
          const version = await newestWorkshopUpdate(
            workshop,
            registry.id,
            project,
            member.version,
            value => !!revocation(view.revocations, project.name, value),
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
) {
  const document = structuredClone(toRaw(environment.document))
  for (const { project, registry, version } of updates) {
    await workshop.install({
      action: 'install',
      registry,
      name: project.name,
      version,
      expectedSource: workshopVersionSource(project.source),
    })
    document.packages[project.name] = workshopDependencySpec(project, version)
  }
  document.sources = document.sources.filter(name => !updates.some(update => update.project.name === name))
  return document
}

/** Shipped content opts in to automatic updates. Use the same workshop releases and installer as a manual update. */
export async function updateShippedPackages(signal: AbortSignal) {
  signal.throwIfAborted()
  if (isDesktop) {
    await window.arcadiaDesktop!.refreshOfficialEnvironments!()
  } else {
    const { refreshWebInstallation, usesWebInstallation } = await import('@/services/webInstallation')
    if (usesWebInstallation) await refreshWebInstallation()
  }
  signal.throwIfAborted()
  const { createWorkshopSource } = await import('../workshop/workshopSource')
  const workshop = createWorkshopSource()
  let packages: { name: string; version: string }[]
  if (workshop.installTarget === 'desktop') {
    packages = (await window.arcadiaDesktop!.listContentPackages!()).packages.filter(pkg => pkg.bundled)
  } else {
    const { readPreparedWebCatalog } = await import('@/services/preparedWebEnvironment')
    packages = (await readPreparedWebCatalog()).packages ?? []
  }
  const view = await workshop.view('official', true)
  if (view.freshness !== 'fresh') throw Error('索引未刷新')
  for (const pkg of packages) {
    signal.throwIfAborted()
    const project = view.projects.find(row => row.name === pkg.name)
    if (!project || project.source.type !== 'npm') continue
    const version = await newestWorkshopUpdate(workshop, view.registry, project, pkg.version)
    signal.throwIfAborted()
    if (version)
      await workshop.install({
        action: 'install',
        registry: view.registry,
        name: pkg.name,
        version,
        expectedSource: workshopVersionSource(project.source),
      })
  }
}
