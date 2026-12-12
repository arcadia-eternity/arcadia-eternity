import { valid } from 'semver'
import { isRecord } from './types.ts'

export const officialBasePackage = '@arcadia-eternity/data-pack-base'
export const officialEnvironmentPackages = {
  'builtin-server': '@arcadia-eternity/environment-default',
  'training-120': '@arcadia-eternity/environment-training-120',
  'random-battle': '@arcadia-eternity/environment-random-battle',
}

// Bundled manifests pin the base version at staging time.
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
      ...(manifest.name === officialEnvironmentPackages['random-battle'] &&
        isRecord(manifest.arcadiaShippedDependencies) &&
        manifest.arcadiaShippedDependencies),
      [officialBasePackage]: baseVersion ?? manifest.version,
    },
  }
}
