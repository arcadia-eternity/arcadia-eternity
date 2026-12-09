import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'
import writeFileAtomic from 'write-file-atomic'
import { officialBasePackage, officialEnvironmentPackages } from './official-environment-packages.ts'
import { contentError, readJson } from './workspace-materials.ts'
import { errorCode, isRecord } from './types.ts'

const workspaceName = 'arcadia-environment-workspace'
const generatedEnvironmentName = (id: string) => `arcadia-environment-${id}`
const officialPackageById = Object.fromEntries(
  Object.entries(officialEnvironmentPackages).map(([id, name]) => [id, name]),
)
const packageLocation = (name: string) => `node_modules/${name}`
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

function lockEntryMatches(spec: string, entry: unknown) {
  if (!isRecord(entry) || typeof entry.version !== 'string') return false
  if (spec === entry.version) return true
  if (semver.validRange(spec)) return semver.satisfies(entry.version, spec)
  return typeof entry.resolved === 'string' && entry.resolved === spec
}

type EnvironmentWorkspaceManifest = {
  name: string
  version: string
  private: true
  dependencies: Record<string, string>
}

type EnvironmentWorkspaceLock = {
  name: string
  version: string
  lockfileVersion: 3
  requires: true
  packages: Record<string, Record<string, unknown>>
}

function newManifest(): EnvironmentWorkspaceManifest {
  return { name: workspaceName, version: '1.0.0', private: true, dependencies: {} }
}

function newLock(manifest: EnvironmentWorkspaceManifest): EnvironmentWorkspaceLock {
  return {
    name: manifest.name,
    version: manifest.version,
    lockfileVersion: 3,
    requires: true,
    packages: {
      '': { name: manifest.name, version: manifest.version, dependencies: {} },
    },
  }
}

async function ensureWorkspaceFiles(root: string) {
  const manifestPath = join(root, 'package.json')
  const lockPath = join(root, 'package-lock.json')
  let manifest = await readJson<EnvironmentWorkspaceManifest>(manifestPath).catch(error => {
    if (errorCode(error) !== 'ENOENT') throw error
    return undefined
  })
  if (!manifest) {
    manifest = newManifest()
    await writeFileAtomic(manifestPath, json(manifest), { mode: 0o600 })
  }
  if (
    !isRecord(manifest) ||
    manifest.name !== workspaceName ||
    manifest.private !== true ||
    !isRecord(manifest.dependencies)
  )
    throw contentError('ENVIRONMENT_WORKSPACE_MANIFEST_INVALID')

  let lock = await readJson<EnvironmentWorkspaceLock>(lockPath).catch(error => {
    if (errorCode(error) !== 'ENOENT') throw error
    return undefined
  })
  if (!lock) {
    lock = newLock(manifest)
    await writeFileAtomic(lockPath, json(lock), { mode: 0o600 })
  }
  if (
    !isRecord(lock) ||
    lock.name !== workspaceName ||
    lock.lockfileVersion !== 3 ||
    !isRecord(lock.packages) ||
    !isRecord(lock.packages[''])
  )
    throw contentError('ENVIRONMENT_WORKSPACE_LOCK_INVALID')
  const rootPackage = lock.packages['']
  if (!isDeepStrictEqual(rootPackage.dependencies, manifest.dependencies)) {
    lock = {
      ...lock,
      packages: {
        ...lock.packages,
        '': { ...rootPackage, dependencies: manifest.dependencies },
      },
    }
    await writeFileAtomic(lockPath, json(lock), { mode: 0o600 })
  }
  return { manifest, lock, manifestPath, lockPath }
}

export async function migrateEnvironmentWorkspace(root: string) {
  const { manifest, lock, manifestPath, lockPath } = await ensureWorkspaceFiles(root)
  const environments = join(root, 'environments')
  const dependencies = { ...manifest.dependencies }
  const entries = { ...lock.packages }
  let changed = false

  for (const id of await readdir(environments)) {
    const directory = join(environments, id)
    const info = await lstat(directory).catch(error => {
      if (errorCode(error) === 'ENOENT') return undefined
      throw error
    })
    if (!info?.isDirectory() || info.isSymbolicLink()) continue
    const environmentManifest = await readJson(join(directory, 'package.json')).catch(error => {
      if (errorCode(error) === 'ENOENT') return undefined
      throw error
    })
    const declaration = isRecord(environmentManifest?.arcadiaEnvironment)
      ? environmentManifest.arcadiaEnvironment
      : undefined
    if (
      !isRecord(environmentManifest) ||
      declaration?.id !== id ||
      typeof environmentManifest.name !== 'string' ||
      typeof environmentManifest.version !== 'string' ||
      !semver.valid(environmentManifest.version) ||
      environmentManifest.name === generatedEnvironmentName(id)
    )
      continue

    const name =
      environmentManifest.name === officialBasePackage && officialPackageById[id]
        ? officialPackageById[id]
        : environmentManifest.name
    if (environmentManifest.name === officialBasePackage && !officialPackageById[id]) continue
    const version = environmentManifest.version
    const location = packageLocation(name)
    if (
      typeof dependencies[name] === 'string' &&
      entries[location]?.version === version &&
      lockEntryMatches(dependencies[name], entries[location])
    )
      continue
    dependencies[name] = version
    entries[location] = { ...entries[location], version }
    changed = true
  }

  if (!changed) return
  const nextManifest = { ...manifest, dependencies }
  const nextLock = {
    ...lock,
    packages: {
      ...entries,
      '': { ...lock.packages[''], dependencies },
    },
  }
  await writeFileAtomic(lockPath, json(nextLock), { mode: 0o600 })
  await writeFileAtomic(manifestPath, json(nextManifest), { mode: 0o600 })
}

export async function isExternalEnvironment(root: string, environmentId: string) {
  const { manifest, lock } = await ensureWorkspaceFiles(root)
  const environmentManifest = await readJson(join(root, 'environments', environmentId, 'package.json')).catch(error => {
    if (errorCode(error) === 'ENOENT') return undefined
    throw error
  })
  if (
    !isRecord(environmentManifest) ||
    typeof environmentManifest.name !== 'string' ||
    typeof environmentManifest.version !== 'string'
  )
    return false
  const name = environmentManifest.name
  const locked = lock.packages[packageLocation(name)]
  const spec = manifest.dependencies[name]
  return (
    typeof spec === 'string' &&
    isRecord(locked) &&
    locked.version === environmentManifest.version &&
    lockEntryMatches(spec, locked)
  )
}

export async function listExternalEnvironmentIds(root: string) {
  const { manifest, lock } = await ensureWorkspaceFiles(root)
  const result: string[] = []
  for (const [name, spec] of Object.entries(manifest.dependencies)) {
    const entry = lock.packages[packageLocation(name)]
    if (!lockEntryMatches(spec, entry)) continue
    for (const id of await readdir(join(root, 'environments'))) {
      const environmentManifest = await readJson(join(root, 'environments', id, 'package.json')).catch(error => {
        if (errorCode(error) === 'ENOENT') return undefined
        throw error
      })
      const declaration = isRecord(environmentManifest?.arcadiaEnvironment)
        ? environmentManifest.arcadiaEnvironment
        : undefined
      if (
        isRecord(environmentManifest) &&
        environmentManifest.name === name &&
        isRecord(entry) &&
        environmentManifest.version === entry.version &&
        declaration?.id === id
      ) {
        result.push(id)
        break
      }
    }
  }
  return result
}

export async function registerExternalEnvironment(
  root: string,
  input: {
    name: string
    version: string
    spec?: string
    resolved?: string
    integrity?: string
    dependencies?: Record<string, string>
  },
) {
  if (
    typeof input.name !== 'string' ||
    !input.name ||
    semver.valid(input.version) !== input.version ||
    (input.integrity !== undefined && !/^sha512-[A-Za-z0-9+/]{86}==$/.test(input.integrity))
  )
    throw contentError('ENVIRONMENT_WORKSPACE_PACKAGE_INVALID')
  const { manifest, lock, manifestPath, lockPath } = await ensureWorkspaceFiles(root)
  const dependencies = { ...manifest.dependencies, [input.name]: input.spec ?? input.version }
  const location = packageLocation(input.name)
  const entry = {
    ...lock.packages[location],
    version: input.version,
    ...(input.resolved && { resolved: input.resolved }),
    ...(input.integrity && { integrity: input.integrity }),
    ...(input.dependencies && { dependencies: input.dependencies }),
  }
  const nextLock = {
    ...lock,
    packages: {
      ...lock.packages,
      '': { ...lock.packages[''], dependencies },
      [location]: entry,
    },
  }
  await writeFileAtomic(lockPath, json(nextLock), { mode: 0o600 })
  await writeFileAtomic(manifestPath, json({ ...manifest, dependencies }), { mode: 0o600 })
}

export async function unregisterExternalEnvironment(root: string, name: string) {
  const { manifest, lock, manifestPath, lockPath } = await ensureWorkspaceFiles(root)
  if (!Object.hasOwn(manifest.dependencies, name)) return
  const dependencies = { ...manifest.dependencies }
  delete dependencies[name]
  const packages = { ...lock.packages }
  delete packages[packageLocation(name)]
  packages[''] = { ...packages[''], dependencies }
  await writeFileAtomic(lockPath, json({ ...lock, packages }), { mode: 0o600 })
  await writeFileAtomic(manifestPath, json({ ...manifest, dependencies }), { mode: 0o600 })
}

export async function readEnvironmentWorkspacePackage(root: string, name: string) {
  const { manifest, lock } = await ensureWorkspaceFiles(root)
  const spec = manifest.dependencies[name]
  const entry = lock.packages[packageLocation(name)]
  if (!spec || !isRecord(entry) || typeof entry.version !== 'string') return undefined
  return { spec, version: entry.version, resolved: entry.resolved, integrity: entry.integrity }
}
