import type { PackManifest, AssetManifest, PresentationManifest } from '@arcadia-eternity/schema'

export type PackSource = 'node-fs' | 'http'

export type DataPackManifest = PackManifest

export type LocaleBundles = Record<string, Record<string, unknown>>

export interface AssetConflict {
  kind: 'assetUri'
  scope: 'assets'
  key: string
  previous: string
  next: string
  manifestId: string
  manifestVersion: string
  manifestUrl: string
}

export interface PackLoaderOptions {
  source?: PackSource
  continueOnError?: boolean
  validateReferences?: boolean
}

export interface PackMetadataResult {
  errors: string[]
  pack?: DataPackManifest
  locales?: LocaleBundles
  presentation?: PresentationManifest[]
  assets?: AssetManifest[]
  assetConflicts?: AssetConflict[]
  source: PackSource
  packRef: string
}
