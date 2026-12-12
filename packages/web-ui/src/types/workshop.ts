import type { WorkshopProject, WorkshopRevocation, WorkshopVersion } from '@arcadia-eternity/pack-loader/workshop'

export interface WorkshopPackageSources {
  npmRegistry: string
  githubGitMirror?: string
}

/** Omitting `registry` selects the official registry. */
export type WorkshopRequest =
  | { action: 'git-status' }
  | { action: 'registries' }
  | { action: 'preview-registry'; site: string }
  | { action: 'add-registry'; site: string; id: string }
  | { action: 'remove-registry'; registry: string }
  | { action: 'view' | 'refresh'; packageSources?: WorkshopPackageSources; registry?: string }
  | {
      action: 'versions'
      packageSources?: WorkshopPackageSources
      registry?: string
      name: string
      expectedSource?: string
    }
  | {
      action: 'install'
      releaseUpdate?: 'preview' | { token: string }
      baseDestination?: { id: string; name: string; revision: string | null; copyOnJoin?: boolean }
      registry?: string
      name: string
      version: string
      environmentId?: string
      expectedRevision?: string
      expectedSource?: string
      packageSources?: WorkshopPackageSources
    }

export interface WorkshopRevokedInstall {
  packageId: string
  name: string
  version: string
  reason: string
}

export interface WorkshopSummary {
  registry: string
  official: boolean
  freshness: 'fresh' | 'stale'
  checkedAt?: string
  error?: { code: string; message: string }
  projects: WorkshopProject[]
  revocations: WorkshopRevocation[]
  revokedInstalled: WorkshopRevokedInstall[]
}

export interface WorkshopRegistryEntry {
  id: string
  site: string
  official: boolean
  addedAt?: string
}

export interface WorkshopRegistryPreview {
  id: string
  site: string
  projects: number
  generatedAt: string
}

/** Package installs return the library entry id; environment installs return a local environment operation. */
export type WorkshopInstallResult = { packageId: string } | { operationId: string }

export type WorkshopResult =
  | { gitAvailable: boolean }
  | WorkshopSummary
  | WorkshopInstallResult
  | WorkshopRegistryPreview
  | { registries: WorkshopRegistryEntry[] }
  | { versions: WorkshopVersion[] }
  | { id: string }

/** Identity of the source used to list versions for a particular package name. */
export const workshopVersionSource = (source: WorkshopProject['source']) =>
  source.type === 'git' ? source.url : source.type
