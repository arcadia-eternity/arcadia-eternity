import { sha256Hex } from '@arcadia-eternity/const'
import { catalogMaterialDigest } from '@arcadia-eternity/pack-loader/node'
import {
  officialEnvironmentPackagesDirectory,
  readInstalledOfficialEnvironments,
  stageOfficialEnvironmentPackages,
} from './official-environments.ts'
import semver from 'semver'
import { matchesWorkshopSource } from '@arcadia-eternity/pack-loader/workshop'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { acquireSource } from './managed-sources.ts'
import { errorCode } from './types.ts'

import { channelRecipes, discoverOfficialRecipes, officialPackage, type PackageUpdate } from './registry-releases.ts'
export {
  officialPackage,
  selectPackageUpdate,
  findPackageUpdate,
  startAutomaticContentUpdates,
  type PackageUpdate,
} from './registry-releases.ts'

async function acquireOfficial(candidate: PackageUpdate, destination: string, signal: AbortSignal) {
  if (
    candidate.name !== officialPackage ||
    !semver.valid(candidate.version) ||
    typeof candidate.range !== 'string' ||
    !candidate.range.trim() ||
    candidate.range.length > 256 ||
    !semver.validRange(candidate.range) ||
    !matchesWorkshopSource({ name: candidate.name, source: { type: 'npm' } }, candidate.url, {
      version: candidate.version,
      npmRegistry: candidate.registry,
    }) ||
    !/^sha512-[A-Za-z0-9+/]{86}==$/.test(candidate.integrity)
  )
    throw new Error('INVALID_OFFICIAL_PACKAGE')
  const { directory } = await acquireSource(
    {
      kind: 'url',
      url:
        candidate.registry === 'https://registry.npmmirror.com/'
          ? candidate.url.replace('https://registry.npmjs.org/', candidate.registry)
          : candidate.url,
      integrity: candidate.integrity,
    },
    { destination, signal },
  )
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  if (
    manifest.name !== officialPackage ||
    manifest.version !== candidate.version ||
    manifest.engines?.arcadia !== candidate.range ||
    manifest.arcadia?.projectId !== 'base' ||
    manifest.arcadia?.namespace !== 'base'
  )
    throw new Error('INVALID_OFFICIAL_PACKAGE')
  return directory
}

async function stageHostEnvironments(candidate: PackageUpdate, destination: string, signal: AbortSignal) {
  const { selected, read } = candidate.release
    ? await channelRecipes(candidate.release, candidate.version, candidate.registry, signal)
    : await discoverOfficialRecipes(candidate.version, candidate.registry, signal)
  return stageOfficialEnvironmentPackages(candidate.version, destination, read, selected)
}

export async function withOfficialUpdateDirectory<T>(
  candidate: PackageUpdate,
  signal: AbortSignal,
  use: (directory: string, environmentPackages: string) => Promise<T>,
) {
  const stage = await mkdtemp(join(tmpdir(), 'arcadia-official-update-'))
  try {
    const release = join(stage, 'release')
    const directory = await acquireOfficial(candidate, release, signal)
    await stageHostEnvironments(candidate, release, signal)
    return await use(directory, officialEnvironmentPackagesDirectory(release))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

/** Newest usable local release satisfying an environment declaration. */
export async function selectServerBaseInRange(
  store: string,
  shipped: string,
  host: string,
  range: string,
  validate?: (directory: string) => Promise<void>,
  dependencyOnly = false,
) {
  const { candidate } = await findInstalledBase(store, shipped, host, { range, validate, dependencyOnly })
  return candidate
}

/** Only completed version directories are eligible. Offline startup never contacts the registry. */
export async function selectServerBase(
  store: string,
  shipped: string,
  host: string,
  pin?: string,
  validate?: (directory: string) => Promise<void>,
  dependencyOnly = false,
) {
  const { candidate, lastError } = await findInstalledBase(store, shipped, host, { pin, validate, dependencyOnly })
  if (candidate) return candidate
  throw new Error('No compatible installed base pack ' + (pin ? 'at version ' + pin : 'for Arcadia ' + host), {
    cause: lastError,
  })
}

async function findInstalledBase(
  store: string,
  shipped: string,
  host: string,
  {
    pin,
    range,
    validate,
    dependencyOnly,
  }: {
    pin?: string
    range?: string
    validate?: (directory: string) => Promise<void>
    dependencyOnly: boolean
  },
) {
  const bundled = JSON.parse(await readFile(join(shipped, 'package.json'), 'utf8'))
  const fallback = { directory: shipped, version: bundled.version as string, cached: false }
  const bundledCompatible = bundled.engines?.arcadia === undefined || semver.satisfies(host, bundled.engines.arcadia)
  if (pin === 'bundled') {
    if (!bundledCompatible) throw new Error('INCOMPATIBLE_OFFICIAL_PACKAGE')
    await validate?.(shipped)
    return { candidate: fallback }
  }
  if (pin && semver.valid(pin) !== pin) throw new Error('Invalid base pack version: ' + pin)
  const entries = await readdir(store, { withFileTypes: true }).catch(error => {
    if (errorCode(error) === 'ENOENT') return []
    throw error
  })
  const candidates = entries
    .filter(entry => entry.isDirectory() && semver.valid(entry.name) === entry.name)
    .map(entry => ({ directory: join(store, entry.name, 'package'), version: entry.name, cached: true }))
  if (bundledCompatible) candidates.push(fallback)
  // Inspect cached ties first to detect an ambiguous release while retaining the shipped reference.
  candidates.sort((a, b) => semver.rcompare(a.version, b.version))
  let lastError
  for (const candidate of candidates) {
    const { directory, version, cached } = candidate
    if (pin && version !== pin) continue
    if (range !== undefined && !semver.satisfies(version, range)) continue
    try {
      if (cached) {
        const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
        if (manifest.name !== officialPackage || manifest.version !== version)
          throw new Error('INVALID_OFFICIAL_PACKAGE')
        if (!manifest.engines?.arcadia?.trim() || !semver.satisfies(host, manifest.engines.arcadia)) continue
        const digest = await catalogMaterialDigest(directory)
        const release = dirname(directory)
        const recorded = await readFile(join(release, '.arcadia-release-digest'), 'utf8')
        if (!dependencyOnly || digest !== recorded) {
          const catalog = await readInstalledOfficialEnvironments(directory, release)
          if (sha256Hex(digest, '\0', JSON.stringify(catalog)) !== recorded)
            throw new Error('OFFICIAL_MATERIAL_DIGEST_MISMATCH')
        }
        if (version === bundled.version && bundledCompatible) {
          if (digest !== (await catalogMaterialDigest(shipped)))
            console.warn('OFFICIAL_BASE_VERSION_CONFLICT', version, 'using bundled materials')
          continue
        }
      }
      await validate?.(directory)
      return { candidate }
    } catch (error) {
      lastError = error
      console.warn('Skipping unusable official base', version, directory, error)
    }
  }
  return { lastError }
}

export async function installServerBaseUpdate(
  store: string,
  candidate: PackageUpdate,
  host: string,
  validate: (directory: string, signal: AbortSignal) => Promise<void>,
  options: { signal?: AbortSignal; beforeCommit?: (directory: string) => Promise<void>; dependencyOnly?: boolean } = {},
) {
  if (!semver.satisfies(host, candidate.range)) throw new Error('INCOMPATIBLE_OFFICIAL_PACKAGE')
  await mkdir(store, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(store, '.install-'))
  try {
    const timeout = AbortSignal.timeout(120000)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const release = join(stage, 'release')
    const directory = await acquireOfficial(candidate, release, signal)
    const catalog = options.dependencyOnly ? undefined : await stageHostEnvironments(candidate, release, signal)
    await validate(directory, signal)
    const material = await catalogMaterialDigest(directory)
    const digest = catalog ? sha256Hex(material, '\0', JSON.stringify(catalog)) : material
    await writeFile(join(release, '.arcadia-release-digest'), digest)
    signal.throwIfAborted()
    await options.beforeCommit?.(directory)
    options.signal?.throwIfAborted()
    try {
      await rename(release, join(store, candidate.version))
    } catch (error) {
      // Concurrent installers can only publish a complete, verified directory at this version.
      if (!['EEXIST', 'ENOTEMPTY'].includes(errorCode(error) ?? '')) throw error
      const installed = join(store, candidate.version)
      const base = join(installed, 'package')
      const installedMaterial = await catalogMaterialDigest(base)
      const installedDigest = catalog
        ? sha256Hex(installedMaterial, '\0', JSON.stringify(await readInstalledOfficialEnvironments(base, installed)))
        : installedMaterial
      if (installedDigest !== digest)
        throw new Error('OFFICIAL_BASE_VERSION_CONFLICT: ' + candidate.version, { cause: error })
    }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
