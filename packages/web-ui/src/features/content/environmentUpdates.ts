import semver from 'semver'
import type { WorkshopProject } from '@arcadia-eternity/pack-loader/workshop'
import { workshopVersionSource } from '@/types/workshop'
import { isDesktop } from '@/utils/env'
import type { WorkshopSource } from '../workshop/workshopSource'

export async function newestWorkshopUpdate(
  workshop: Pick<WorkshopSource, 'versions'>,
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

/** Refresh the official environment catalog and prepare any new upstream environment releases. */
export async function updateOfficialEnvironments(signal: AbortSignal) {
  signal.throwIfAborted()
  if (isDesktop) await window.arcadiaDesktop!.refreshOfficialEnvironments!()
  signal.throwIfAborted()
}
