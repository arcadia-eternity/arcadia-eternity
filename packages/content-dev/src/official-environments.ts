import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { valid } from 'semver'
import { officialBasePackage, resolveOfficialWorkspaceManifest } from './official-environment-packages.ts'
import { errorCode } from './types.ts'
import { contentError, readJson } from './workspace-materials.ts'

import { officialEnvironmentCatalog } from './registry-releases.ts'
export type { OfficialEnvironmentCatalog } from './registry-releases.ts'

export const officialEnvironmentPackagesDirectory = (release: string) => join(release, 'environment-packages')

async function officialBaseVersion(root: string) {
  const manifest = await readJson(join(root, 'package.json'))
  if (manifest.name !== officialBasePackage || typeof manifest.version !== 'string' || !valid(manifest.version))
    throw contentError('BUNDLED_PACKAGE_INVALID')
  return manifest.version
}

function bundledManifestReader(resolve: (specifier: string) => string, baseVersion: string) {
  return async (name: string) => {
    const manifest = JSON.parse(await readFile(resolve(name + '/package.json'), 'utf8'))
    return resolveOfficialWorkspaceManifest(manifest, baseVersion)
  }
}

export async function readOfficialEnvironments(root: string, resolve: (specifier: string) => string) {
  const version = await officialBaseVersion(root)
  return officialEnvironmentCatalog(version, bundledManifestReader(resolve, version))
}

export async function readInstalledOfficialEnvironments(base: string, release: string) {
  const packages = officialEnvironmentPackagesDirectory(release)
  const info = await lstat(packages).catch(error => {
    if (errorCode(error) === 'ENOENT') throw contentError('OFFICIAL_ENVIRONMENT_PACKAGES_MISSING')
    throw error
  })
  if (!info.isDirectory()) throw contentError('OFFICIAL_ENVIRONMENT_PACKAGES_INVALID')
  return officialEnvironmentCatalog(await officialBaseVersion(base), name =>
    readJson(join(packages, name, 'package.json')),
  )
}

export async function stageOfficialEnvironmentPackages(
  version: string,
  release: string,
  read: (name: string) => Promise<unknown>,
) {
  const manifests = new Map<string, unknown>()
  const catalog = await officialEnvironmentCatalog(version, async name => {
    const manifest = await read(name)
    const resolved = resolveOfficialWorkspaceManifest(manifest, version)
    manifests.set(name, resolved)
    return resolved
  })
  for (const [name, manifest] of manifests) {
    const file = join(officialEnvironmentPackagesDirectory(release), name, 'package.json')
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify(manifest), { flag: 'wx' })
  }
  return catalog
}

export function stageBundledOfficialEnvironmentPackages(
  version: string,
  release: string,
  resolve: (specifier: string) => string,
) {
  return stageOfficialEnvironmentPackages(version, release, bundledManifestReader(resolve, version))
}
