import { sha256Hex } from '@arcadia-eternity/const'
import { channelName, channelUrl, recipeIdentity, releaseChannels, type ChannelRelease } from './release-channels.ts'
import semver from 'semver'
import loader from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }
import { loadOfficialApproval, matchesShippedRecipe } from '@arcadia-eternity/pack-loader/browser-install'
import { matchesWorkshopSource } from '@arcadia-eternity/pack-loader/workshop'
import { isRecord } from './types.ts'
import { officialBasePackage, officialEnvironmentPackages } from './official-environment-packages.ts'
import { environmentManifestDocument, type EnvironmentDocumentV2 } from './debug-environments.ts'

export { officialBasePackage as officialPackage } from './official-environment-packages.ts'

export interface PackageUpdate {
  release?: ChannelRelease
  name: string
  version: string
  range: string
  url: string
  integrity: string
  registry?: string
}

export function startAutomaticContentUpdates(
  update: (options: { signal: AbortSignal }) => Promise<unknown>,
  onError: (error: unknown) => void,
) {
  const controller = new AbortController()
  let running: Promise<void> | undefined
  let timer: NodeJS.Timeout
  function schedule(delay: number) {
    timer = setTimeout(() => {
      running = check()
    }, delay)
    timer.unref?.()
  }
  async function check() {
    let delay = 30 * 60 * 1000
    try {
      await update({ signal: controller.signal })
    } catch (error) {
      if (controller.signal.aborted) return
      onError(error)
      delay = 15 * 60 * 1000
    }
    if (!controller.signal.aborted) schedule(delay)
  }
  schedule(3000)
  return () => {
    controller.abort()
    clearTimeout(timer)
    return running
  }
}

export function selectPackageUpdate(
  metadata: unknown,
  name: string,
  current: string,
  engineVersion: string,
  registry = 'https://registry.npmjs.org/',
  allowed = '*',
): PackageUpdate | null {
  if (
    !isRecord(metadata) ||
    metadata.name !== name ||
    !isRecord(metadata.versions) ||
    !isRecord(metadata['dist-tags']) ||
    typeof metadata['dist-tags'].latest !== 'string' ||
    !semver.valid(metadata['dist-tags'].latest)
  )
    throw new Error('npm 返回了无效的包版本清单')
  const latest = metadata['dist-tags'].latest
  const candidates = Object.keys(metadata.versions)
    .filter(
      version =>
        semver.valid(version) &&
        !semver.prerelease(version) &&
        semver.gt(version, current) &&
        semver.satisfies(version, allowed) &&
        semver.lte(version, latest),
    )
    .sort(semver.rcompare)
  for (const version of candidates) {
    const pkg = metadata.versions[version]
    if (!isRecord(pkg)) throw new Error('npm 返回了无效的包版本清单')
    const range = isRecord(pkg.engines) && pkg.engines.arcadia
    if (
      pkg.deprecated ||
      typeof range !== 'string' ||
      !range.trim() ||
      range.length > 256 ||
      !semver.satisfies(engineVersion, range)
    )
      continue
    if (
      pkg.version !== version ||
      !isRecord(pkg.dist) ||
      typeof pkg.dist.tarball !== 'string' ||
      !matchesWorkshopSource({ name, source: { type: 'npm' } }, pkg.dist.tarball, { version, npmRegistry: registry }) ||
      typeof pkg.dist.integrity !== 'string' ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.dist.integrity)
    )
      throw new Error('npm 返回了无效的发行归档')
    return { name, version, range, url: pkg.dist.tarball, integrity: pkg.dist.integrity, registry }
  }
  return null
}

export async function findPackageUpdate(
  name: string,
  current: string,
  engineVersion: string,
  signal?: AbortSignal,
  registry = 'https://registry.npmjs.org/',
  allowed = '*',
) {
  const url = registry + encodeURIComponent(name)
  const metadata = await registryJson(url, 'application/vnd.npm.install-v1+json', signal)
  return selectPackageUpdate(metadata, name, current, engineVersion, registry, allowed)
}

export async function registryJson(url: string, accept: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(20000)
  const response = await fetch(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new Error('无法检查 npm 包更新（HTTP ' + response.status + '）')
  // The full version history is needed to find a compatible release below latest.
  const limit = 8 * 1024 * 1024
  if (!response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel()
    throw new Error('npm 版本清单过大或为空')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit) throw new Error('npm 版本清单过大')
    chunks.push(chunk)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

export type OfficialEnvironmentCatalog = {
  defaultEnvironment: string
  environments: EnvironmentDocumentV2[]
  packages: {
    id: string
    name: string
    version: string
    dependencies: Record<string, string>
    resolved?: string
    integrity?: string
  }[]
}

export async function officialEnvironmentCatalog(
  baseVersion: string,
  read: (name: string, version: string) => Promise<unknown>,
  selection: unknown = Object.keys(officialEnvironmentPackages),
): Promise<OfficialEnvironmentCatalog> {
  const versions = officialRecipeVersions(baseVersion, selection)
  const entries = await Promise.all(
    Object.entries(officialEnvironmentPackages)
      .filter(([id]) => versions.has(id))
      .map(async ([id, name]) => {
        const version = versions.get(id)!
        const manifest = await read(name, version)
        if (
          !isRecord(manifest) ||
          manifest.name !== name ||
          typeof manifest.version !== 'string' ||
          manifest.version !== version ||
          !semver.valid(manifest.version)
        )
          throw new Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
        const dependencies = isRecord(manifest.dependencies) ? manifest.dependencies : {}
        const dist = isRecord(manifest.dist) ? manifest.dist : {}
        const resolved = typeof dist.tarball === 'string' ? dist.tarball : undefined
        const integrity = typeof dist.integrity === 'string' ? dist.integrity : undefined
        if (
          (resolved !== undefined && !resolved.startsWith('https://')) ||
          (integrity !== undefined && !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity))
        )
          throw new Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
        const baseRange = dependencies[officialBasePackage]
        if (
          typeof baseRange !== 'string' ||
          ((id === 'random-battle' || Object.keys(dependencies).length > 1) && baseRange !== baseVersion) ||
          (baseRange !== 'workspace:*' && (!semver.validRange(baseRange) || !semver.satisfies(baseVersion, baseRange)))
        )
          throw new Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
        const document = environmentManifestDocument({
          ...manifest,
          dependencies: { ...dependencies, [officialBasePackage]: baseVersion },
        })
        if (
          document.id !== id ||
          document.sources.length ||
          (Object.keys(document.packages).length !== 1 && !(await matchesShippedRecipe(document))) ||
          document.packages[officialBasePackage] !== baseVersion
        )
          throw new Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
        return {
          document,
          package: {
            id,
            name,
            version: manifest.version,
            dependencies: Object.fromEntries(
              Object.entries(dependencies).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
            ),
            ...(resolved && { resolved }),
            ...(integrity && { integrity }),
          },
        }
      }),
  )
  return {
    defaultEnvironment: 'builtin-server',
    environments: entries.map(entry => entry.document),
    packages: entries.map(entry => entry.package),
  }
}

function officialRecipeVersions(baseVersion: string, selection: unknown) {
  const versions = new Map<string, string>()
  if (!Array.isArray(selection)) throw new Error('OFFICIAL_ENVIRONMENT_LIST_INVALID')
  for (const item of selection) {
    const id = isRecord(item) ? item.id : item
    const version = isRecord(item) ? item.version : baseVersion
    if (
      typeof id !== 'string' ||
      !Object.hasOwn(officialEnvironmentPackages, id) ||
      versions.has(id) ||
      typeof version !== 'string' ||
      semver.valid(version) !== version
    )
      throw new Error('OFFICIAL_ENVIRONMENT_LIST_INVALID')
    versions.set(id, version)
  }
  if (!versions.has('builtin-server') || !versions.has('training-120'))
    throw new Error('OFFICIAL_ENVIRONMENT_LIST_INVALID')
  return versions
}

// Search the history: latest may already target a different base or engine.
export function selectRecipeVersion(metadata: unknown, name: string, baseVersion: string, current?: string) {
  if (
    !isRecord(metadata) ||
    metadata.name !== name ||
    !isRecord(metadata.versions) ||
    !isRecord(metadata['dist-tags']) ||
    typeof metadata['dist-tags'].latest !== 'string' ||
    !semver.valid(metadata['dist-tags'].latest)
  )
    return current
  const latest = metadata['dist-tags'].latest
  for (const [version, pkg] of Object.entries(metadata.versions)
    .filter(
      ([v]) =>
        semver.valid(v) === v && !semver.prerelease(v) && semver.lte(v, latest) && (!current || semver.gt(v, current)),
    )
    .sort(([a], [b]) => semver.rcompare(a, b))) {
    if (
      isRecord(pkg) &&
      pkg.name === name &&
      pkg.version === version &&
      !pkg.deprecated &&
      isRecord(pkg.dependencies) &&
      pkg.dependencies[officialBasePackage] === baseVersion &&
      isRecord(pkg.engines) &&
      typeof pkg.engines.arcadia === 'string' &&
      semver.satisfies(loader.arcadiaEngineVersion, pkg.engines.arcadia)
    )
      return version
  }
  return current
}

export async function discoverOfficialRecipes(
  baseVersion: string,
  registry = 'https://registry.npmjs.org/',
  signal?: AbortSignal,
  selection?: unknown,
) {
  const installed = selection === undefined ? undefined : officialRecipeVersions(baseVersion, selection)
  const manifests = new Map<string, unknown>()
  const selected = await Promise.all(
    Object.entries(officialEnvironmentPackages)
      .filter(([id]) => !installed || installed.has(id))
      .map(async ([id, name]) => {
        const current = installed?.get(id)
        const url = registry.replace(/\/?$/, '/') + encodeURIComponent(name)
        let version = current ?? baseVersion
        try {
          const metadata = await registryJson(url, 'application/json', signal)
          version = selectRecipeVersion(metadata, name, baseVersion, current) ?? version
        } catch {
          signal?.throwIfAborted()
        }
        const read = async (v: string) => {
          const pkg = await fetchOfficialEnvironmentPackage(name, v, registry, signal)
          if (
            !isRecord(pkg) ||
            pkg.name !== name ||
            pkg.version !== v ||
            pkg.deprecated ||
            (pkg.engines !== undefined &&
              (!isRecord(pkg.engines) ||
                typeof pkg.engines.arcadia !== 'string' ||
                !semver.satisfies(loader.arcadiaEngineVersion, pkg.engines.arcadia)))
          )
            throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
          if (pkg.arcadiaApproval) {
            if (!isRecord(pkg.dependencies) || pkg.dependencies[officialBasePackage] !== baseVersion)
              throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
            const doc = environmentManifestDocument(pkg)
            if (doc.id !== id || doc.sources.length) throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
            if (!(await matchesShippedRecipe(doc))) {
              await loadOfficialApproval(name, v, signal)
              if (!(await matchesShippedRecipe(doc))) throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
            }
          }
          return pkg
        }
        try {
          manifests.set(name, await read(version))
        } catch (error) {
          if (!current || current === version || signal?.aborted) throw error
          version = current
          manifests.set(name, await read(current))
        }
        return { id, version }
      }),
  )
  return { selected, read: async (name: string) => manifests.get(name) }
}

export async function fetchOfficialEnvironmentCatalog(
  baseVersion: string,
  registry = 'https://registry.npmjs.org/',
  signal?: AbortSignal,
  selection?: unknown,
) {
  const { selected, read } = await discoverOfficialRecipes(baseVersion, registry, signal, selection)
  return officialEnvironmentCatalog(baseVersion, read, selected)
}

export function fetchOfficialEnvironmentPackage(
  name: string,
  version: string,
  registry = 'https://registry.npmjs.org/',
  signal?: AbortSignal,
) {
  const normalizedRegistry = registry.endsWith('/') ? registry : registry + '/'
  return registryJson(
    normalizedRegistry + encodeURIComponent(name) + '/' + encodeURIComponent(version),
    'application/json',
    signal,
  )
}

export async function readReleaseChannel(requested?: string, signal?: AbortSignal) {
  const name = channelName.parse(requested)
  const catalog = releaseChannels.parse(await registryJson(channelUrl, 'application/json', signal))
  const release = catalog[name]
  if (!semver.satisfies(loader.arcadiaEngineVersion, release.engine)) throw Error('INCOMPATIBLE_RELEASE_CHANNEL')
  return release
}

export async function findChannelBaseUpdate(
  current: string,
  requested?: string,
  signal?: AbortSignal,
  registry = 'https://registry.npmjs.org/',
) {
  const release = await readReleaseChannel(requested, signal)
  const { version, integrity } = release.base
  if (!semver.gt(version, current)) return null
  const name = officialBasePackage
  const metadata = await registryJson(
    registry.replace(/\/?$/, '/') + encodeURIComponent(name),
    'application/vnd.npm.install-v1+json',
    signal,
  )
  if (!isRecord(metadata) || metadata.name !== name || !isRecord(metadata.versions))
    throw Error('INVALID_OFFICIAL_PACKAGE')
  // Only the exact channel pin is eligible, even when the registry moves its latest tag.
  const update = selectPackageUpdate(
    { name, versions: { [version]: metadata.versions[version] }, 'dist-tags': { latest: version } },
    name,
    current,
    loader.arcadiaEngineVersion,
    registry,
  )
  if (!update || update.integrity !== integrity) throw Error('CHANNEL_BASE_MISMATCH')
  return { ...update, release }
}

export async function channelRecipes(
  release: ChannelRelease,
  baseVersion: string,
  registry = 'https://registry.npmjs.org/',
  signal?: AbortSignal,
) {
  if (release.base.version !== baseVersion) throw Error('CHANNEL_BASE_MISMATCH')
  const selected = Object.entries(release.environments).map(([id, pin]) => ({ id, version: pin.version }))
  const read = async (name: string, version: string) => {
    const id = Object.entries(officialEnvironmentPackages).find(([, pkg]) => pkg === name)?.[0]
    if (!id || !Object.hasOwn(release.environments, id)) throw Error('OFFICIAL_ENVIRONMENT_LIST_INVALID')
    const pin = release.environments[id as keyof ChannelRelease['environments']]
    const pkg = await fetchOfficialEnvironmentPackage(name, version, registry, signal)
    if (
      !isRecord(pkg) ||
      pkg.name !== name ||
      pkg.version !== pin.version ||
      pkg.deprecated ||
      !isRecord(pkg.dist) ||
      pkg.dist.integrity !== pin.integrity ||
      !isRecord(pkg.dependencies) ||
      pkg.dependencies[officialBasePackage] !== baseVersion ||
      !isRecord(pkg.engines) ||
      typeof pkg.engines.arcadia !== 'string' ||
      !semver.satisfies(loader.arcadiaEngineVersion, pkg.engines.arcadia) ||
      sha256Hex(recipeIdentity(pkg)) !== pin.digest
    )
      throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
    const doc = environmentManifestDocument(pkg)
    if (doc.id !== id || doc.sources.length) throw Error('OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH: ' + name)
    if (!(await matchesShippedRecipe(doc))) await loadOfficialApproval(name, version, signal)
    return pkg
  }
  return { selected, read }
}

export async function fetchChannelCatalog(
  baseVersion: string,
  registry?: string,
  signal?: AbortSignal,
  requested?: string,
) {
  const release = await readReleaseChannel(requested, signal)
  const { read, selected } = await channelRecipes(release, baseVersion, registry, signal)
  return officialEnvironmentCatalog(baseVersion, read, selected)
}
