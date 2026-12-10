import { valid } from 'semver'
import { isRecord } from './types.ts'

export const officialBasePackage = '@arcadia-eternity/data-pack-base'
export const officialEnvironmentPackages = {
  'builtin-server': '@arcadia-eternity/environment-default',
  'training-120': '@arcadia-eternity/environment-training-120',
}

// Official environment package versions advance independently. Bundled manifests pin the compatible base at staging time.
export function resolveOfficialWorkspaceManifest(manifest: unknown, baseVersion?: string): unknown {
  if (
    !isRecord(manifest) ||
    typeof manifest.name !== 'string' ||
    !Object.values(officialEnvironmentPackages).includes(manifest.name) ||
    typeof manifest.version !== 'string' ||
    !valid(manifest.version) ||
    !isRecord(manifest.dependencies) ||
    manifest.dependencies[officialBasePackage] !== 'workspace:*'
  )
    return manifest
  return {
    ...manifest,
    dependencies: {
      ...manifest.dependencies,
      [officialBasePackage]: baseVersion ?? manifest.version,
    },
  }
}
