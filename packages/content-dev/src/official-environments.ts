import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { valid } from 'semver'
import {
  officialBasePackage,
  officialEnvironmentPackages,
  resolveOfficialWorkspaceManifest,
} from './official-environment-packages.ts'
import { errorCode } from './types.ts'
import { contentError, readJson } from './workspace-materials.ts'

import { officialEnvironmentCatalog } from './registry-releases.ts'
export type { OfficialEnvironmentCatalog } from './registry-releases.ts'

export const officialEnvironmentPackagesDirectory = (release: string) => join(release, 'environment-packages')

async function officialBaseRelease(root: string) {
  const manifest = await readJson(join(root, 'package.json'))
  if (manifest.name !== officialBasePackage || typeof manifest.version !== 'string' || !valid(manifest.version))
    throw contentError('BUNDLED_PACKAGE_INVALID')
  return manifest.version
}

async function bundledSelection(resolve: (specifier: string) => string) {
  const selection = []
  for (const [id, name] of Object.entries(officialEnvironmentPackages)) {
    try {
      const manifest = JSON.parse(await readFile(resolve(name + '/package.json'), 'utf8'))
      selection.push({ id, version: manifest.version })
    } catch (error) {
      if (id !== 'random-battle' || errorCode(error) !== 'ENOENT') throw error
    }
  }
  return selection
}

function bundledManifestReader(resolve: (specifier: string) => string, baseVersion: string) {
  return async (name: string) => {
    const manifest = JSON.parse(await readFile(resolve(name + '/package.json'), 'utf8'))
    return resolveOfficialWorkspaceManifest(manifest, baseVersion)
  }
}

export async function readOfficialEnvironments(root: string, resolve: (specifier: string) => string) {
  const version = await officialBaseRelease(root)
  return officialEnvironmentCatalog(version, bundledManifestReader(resolve, version), await bundledSelection(resolve))
}

export async function readInstalledOfficialEnvironments(base: string, release: string) {
  const packages = officialEnvironmentPackagesDirectory(release)
  const info = await lstat(packages).catch(error => {
    if (errorCode(error) === 'ENOENT') throw contentError('OFFICIAL_ENVIRONMENT_PACKAGES_MISSING')
    throw error
  })
  if (!info.isDirectory()) throw contentError('OFFICIAL_ENVIRONMENT_PACKAGES_INVALID')
  const version = await officialBaseRelease(base)
  const selection = await readFile(join(packages, 'selection.json'), 'utf8').then(
    text => JSON.parse(text),
    error => {
      if (errorCode(error) !== 'ENOENT') throw error
      return ['builtin-server', 'training-120']
    },
  )
  return officialEnvironmentCatalog(version, name => readJson(join(packages, name, 'package.json')), selection)
}

export async function stageOfficialEnvironmentPackages(
  version: string,
  release: string,
  read: (name: string, version: string) => Promise<unknown>,
  selection?: unknown,
) {
  const manifests = new Map<string, unknown>()
  const catalog = await officialEnvironmentCatalog(
    version,
    async (name, recipeVersion) => {
      const manifest = await read(name, recipeVersion)
      manifests.set(name, manifest)
      return manifest
    },
    selection,
  )
  for (const [name, manifest] of manifests) {
    const file = join(officialEnvironmentPackagesDirectory(release), name, 'package.json')
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify(manifest), { flag: 'wx' })
  }
  const selected = catalog.packages.map(({ id, version }) => ({ id, version }))
  await writeFile(join(officialEnvironmentPackagesDirectory(release), 'selection.json'), JSON.stringify(selected), {
    flag: 'wx',
  })
  return catalog
}

export async function stageBundledOfficialEnvironmentPackages(
  version: string,
  release: string,
  resolve: (specifier: string) => string,
) {
  return stageOfficialEnvironmentPackages(
    version,
    release,
    bundledManifestReader(resolve, version),
    await bundledSelection(resolve),
  )
}
