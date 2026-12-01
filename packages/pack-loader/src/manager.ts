import type { PackMetadataResult } from './types'

export type InstallSource = 'builtin' | 'workspace' | 'file' | 'git' | 'npm' | 'http'

export interface InstalledPack {
  packageName?: string
  id: string
  version: string
  kind: 'data' | 'asset'
  source: InstallSource
  entry: string
  root?: string
  resolved?: string
  integrity?: string
  installedAt?: string
}

export interface PackInstallRequest {
  source: InstallSource
  specifier: string
  entry?: string
  integrity?: string
}

export interface PackManager<LoadResult = PackMetadataResult> {
  listInstalled(): Promise<InstalledPack[]>
  has(packageKey: string): Promise<boolean>
  install(request: PackInstallRequest): Promise<InstalledPack>
  load(entryRef: string): Promise<LoadResult>
}
