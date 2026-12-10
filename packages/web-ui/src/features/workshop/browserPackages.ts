import type { readWebInstallation } from '@/services/webInstallation'
import type { RootManifest } from 'upm/resolver'
import type { Json } from '@arcadia-eternity/pack-loader/native'
import type { WorkshopGraphPackage, WorkshopInstallTarget, WorkshopView } from '@arcadia-eternity/pack-loader/workshop'
import { installWorkshopPackages } from './upm-browser/install'

export const baseName = '@arcadia-eternity/data-pack-base'
export const baseLocation = 'node_modules/' + baseName
export const hostArchive = 'file:host-base.tgz'
export const candidateArchive = /^file:candidates\/[\w.-]+\.tgz$/
export const dependencyFields = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const

export interface Manifest extends RootManifest {
  name: string
  version: string
  engines?: Json
  arcadia?: unknown
  arcadiaSkins?: unknown
  arcadiaSkinDependencies?: unknown
  arcadiaEnvironment?: { schemaVersion: number; rules?: unknown; requires?: unknown; sources: string[] }
}
export interface BrowserPackage {
  location: string
  manifest: Manifest
  resolved: string
  integrity?: string
  dependencies: Record<string, string>
  read(path: string): Promise<Uint8Array>
  readJson(path: string): Promise<unknown>
}
export interface BrowserInstallation {
  base?: Awaited<ReturnType<typeof readWebInstallation>>
  lockfile?: string
  root: Manifest
  readRecipe?: (path: string) => Promise<Uint8Array>
  packages: Map<string, BrowserPackage>
  graph: WorkshopGraphPackage[]
}

export async function withBrowserPackages<T>(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  baseVersion: string,
  use: (installation: BrowserInstallation) => Promise<T>,
  additions: WorkshopInstallTarget[] = [],
  previousLock?: string,
  roomAcquisition = false,
  roomPins?: ReadonlyMap<string, string>,
): Promise<T> {
  if (!window.isSecureContext) throw new Error('网页工坊安装需要 HTTPS 或 localhost。')
  return use(
    await installWorkshopPackages(view, target, baseVersion, additions, previousLock, roomAcquisition, roomPins),
  )
}
