import { sha256Hex } from '@arcadia-eternity/const'
import { inspectNpmProject } from '@arcadia-eternity/pack-loader/node'
import { contentError, materialFiles, writeMaterials } from './workspace-materials.ts'
import { packageLocation, verifyArchive, readArchiveFiles } from './environment-sharing.ts'
import { parseDependencySpec, satisfiesSpec } from '@arcadia-eternity/pack-loader/workshop'
import { createHash } from 'node:crypto'
import { lstat, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { errorCode } from './types.ts'
import { candidateSpec, matchesDirectPin } from './dependency-specs.ts'

function projectDigest(files: Awaited<ReturnType<typeof materialFiles>>) {
  const hash = createHash('sha256')
  for (const { path, bytes } of files) {
    if (path === 'node_modules/.package-lock.json') continue
    hash.update(JSON.stringify([path, bytes.length])).update(bytes)
  }
  return hash.digest('hex')
}

async function captureProject(directory: string, signal?: AbortSignal) {
  // Managed snapshots use package-lock.json. Never let npm consult an uncaptured override.
  const shrinkwrap = await lstat(join(directory, 'npm-shrinkwrap.json')).catch(error => {
    if (errorCode(error) !== 'ENOENT') throw error
  })
  if (shrinkwrap) throw contentError('SOURCE_INTEGRITY_MISMATCH')
  return (await materialFiles(directory, { signal })).filter(file => file.path !== 'node_modules/.package-lock.json')
}

async function inspectSnapshot(files: Awaited<ReturnType<typeof materialFiles>>, signal?: AbortSignal) {
  const scratch = await mkdtemp(join(tmpdir(), 'arcadia-installed-snapshot-'))
  try {
    await writeMaterials(scratch, files, { signal })
    const inspection = await inspectNpmProject(scratch, { includeRuleSets: true })
    signal?.throwIfAborted()
    return inspection
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

export async function inspectInstalledProject(directory: string, signal?: AbortSignal) {
  const materials = await captureProject(directory, signal)
  return { digest: projectDigest(materials), inspection: await inspectSnapshot(materials, signal) }
}

export async function requireInstalledFiles(directory: string, paths: string[]) {
  for (const path of paths) {
    await lstat(join(directory, path)).catch(error => {
      if (errorCode(error) === 'ENOENT') throw contentError('INSTALL_SOURCE_OFFLINE')
      throw error
    })
  }
}

/** Follow npm's nearest installed lock locations, including hoisted peers. */
export function lockedClosure(
  packages: Record<
    string,
    {
      dependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
      peerDependenciesMeta?: Record<string, { optional?: boolean }>
      resolved?: string
      integrity?: unknown
    }
  >,
  roots: string[],
) {
  const retained = new Map<string, boolean>()
  function visit(location: string, required: boolean) {
    if (retained.get(location) === true || (retained.has(location) && !required)) return
    retained.set(location, required)
    const entry = packages[location]
    if (!entry) return
    const edges = { ...entry.peerDependencies, ...entry.dependencies, ...entry.optionalDependencies }
    for (const name of Object.keys(edges)) {
      if (!/^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/.test(name)) throw contentError('INSTALL_LOCK_INVALID')
      const optional =
        Object.hasOwn(entry.optionalDependencies ?? {}, name) ||
        (!Object.hasOwn(entry.dependencies ?? {}, name) && entry.peerDependenciesMeta?.[name]?.optional === true)
      let parent = location
      while (parent && !Object.hasOwn(packages, `${parent}/node_modules/${name}`)) {
        parent = parent.slice(0, Math.max(0, parent.lastIndexOf('/node_modules/')))
      }
      const child = `${parent ? parent + '/' : ''}node_modules/${name}`
      if (Object.hasOwn(packages, child) || !optional) visit(child, required && !optional)
    }
  }
  for (const root of roots) visit(root, true)
  return retained
}

export async function validateInstalledClosure(
  packages: Parameters<typeof lockedClosure>[0],
  retained: ReturnType<typeof lockedClosure>,
  read: (path: string) => Promise<Buffer | undefined>,
) {
  const archives = new Map<string, Buffer>()
  for (const [location, required] of retained) {
    const entry = packages[location]
    if (!entry || !(await read(location + '/package.json'))) {
      if (required) throw contentError('INSTALL_SOURCE_OFFLINE')
      retained.delete(location)
      continue
    }
    if (!entry.resolved?.startsWith('file:')) continue
    if (!candidateSpec.test(entry.resolved)) throw contentError('INSTALL_LOCK_INVALID')
    const path = entry.resolved.slice(5)
    const bytes = archives.get(path) ?? (await read(path))
    if (!bytes) throw contentError('INSTALL_SOURCE_OFFLINE')
    verifyArchive(bytes, typeof entry.integrity === 'string' ? entry.integrity : '')
    archives.set(path, bytes)
  }
  return archives
}

export async function hasInstalledClosure(
  directory: string,
  name: string,
  packages: Parameters<typeof lockedClosure>[0],
  signal?: AbortSignal,
) {
  try {
    await validateInstalledClosure(
      packages,
      lockedClosure(packages, [`node_modules/${name}`]),
      async subtree => (await materialFiles(directory, { signal, subtree })).find(file => file.path === subtree)?.bytes,
    )
    return true
  } catch (error) {
    if (errorCode(error) === 'INSTALL_SOURCE_OFFLINE') return false
    throw error
  }
}

/** Copy the selected installed npm subtree into a fresh project. Both inputs are read leases. */
export async function copyEnvironmentMember(
  source: string,
  name: string,
  target: string | undefined,
  destination: string,
  signal?: AbortSignal,
) {
  const { archive, inspection } = await copyMember(source, name, target, destination, signal)
  return { archive: archive!, inspection }
}

/** Attach one already installed root without resolving new versions or replacing existing pins. */
export async function copyBattlePackage(
  source: string,
  name: string,
  target: string,
  destination: string,
  signal?: AbortSignal,
) {
  const { inspection } = await copyMember(source, name, target, destination, signal, { battle: true })
  return inspection
}

type RequestedRoots = { packages: Readonly<Record<string, string>>; registry: string }

/** Reuse a library checkout's installed bytes without changing its Git declaration or lock provenance. */
export async function copyGitEnvironmentMember(
  source: string,
  name: string,
  target: string | undefined,
  destination: string,
  signal: AbortSignal | undefined,
  gitDeclaration: string,
  expected: { digest?: string; locations: string[] },
  requested?: RequestedRoots,
) {
  return copyMember(source, name, target, destination, signal, {
    git: { declaration: gitDeclaration, ...expected },
    requested,
  })
}

async function copyMember(
  source: string,
  name: string,
  target: string | undefined,
  destination: string,
  signal?: AbortSignal,
  {
    git,
    requested,
    battle,
  }: {
    git?: { declaration: string; digest?: string; locations: string[] }
    requested?: RequestedRoots
    battle?: boolean
  } = {},
) {
  const gitDeclaration = git?.declaration
  if (git) {
    await requireInstalledFiles(source, [
      'package.json',
      'package-lock.json',
      ...git.locations.map(path => path + '/package.json'),
    ])
    if (!git.digest) throw contentError('INSTALL_SOURCE_OFFLINE')
  }
  const materials = git ? await captureProject(source, signal) : await materialFiles(source, { signal })
  // The recorded digest binds the captured lock pins and all installed bytes together.
  if (git && projectDigest(materials) !== git.digest) throw contentError('SOURCE_INTEGRITY_MISMATCH')
  const inspection = git ? await inspectSnapshot(materials, signal) : await inspectNpmProject(source)
  const root = inspection.packages.find(
    pkg =>
      pkg.name === name && pkg.manifest && (gitDeclaration === undefined || pkg.location === 'node_modules/' + name),
  )
  if (!root) throw contentError('ENVIRONMENT_PACKAGE_MISMATCH')
  if (
    gitDeclaration !== undefined &&
    (parseDependencySpec(gitDeclaration)?.type !== 'git' || !satisfiesSpec(root.version, gitDeclaration, root.resolved))
  )
    throw contentError('ENVIRONMENT_PACKAGE_MISMATCH')
  const groups = Map.groupBy(materials, file => packageLocation(file.path))
  const captured = new Map(materials.map(file => [file.path, file.bytes]))
  const files = new Map(
    (target ? await materialFiles(target, { signal, allowMissingLock: true }) : []).map(file => [
      file.path,
      file.bytes,
    ]),
  )
  const sourceLock = JSON.parse(captured.get('package-lock.json')!.toString())
  const manifest = JSON.parse(
    files.get('package.json')?.toString() ??
      '{"name":"arcadia-member","version":"1.0.0","private":true,"dependencies":{}}',
  )
  const lock = JSON.parse(files.get('package-lock.json')?.toString() ?? '{"lockfileVersion":3,"packages":{"":{}}}')
  const installedSpec = sourceLock.packages['']?.dependencies?.[name]
  if (battle && (typeof installedSpec !== 'string' || root.location !== 'node_modules/' + name))
    throw contentError('ENVIRONMENT_PACKAGE_MISMATCH')
  if (battle && lock.packages[root.location])
    throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT', '环境中已存在内容包：' + name)
  const oldRoot = lock.packages[`node_modules/${name}`]
  if (
    gitDeclaration !== undefined &&
    target &&
    (requested ||
      (oldRoot &&
        (!satisfiesSpec(oldRoot.version, gitDeclaration, oldRoot.resolved) ||
          !(await hasInstalledClosure(target, name, lock.packages, signal).catch(error => {
            if (errorCode(error) === 'SOURCE_INTEGRITY_MISMATCH') return false
            throw error
          })))))
  ) {
    const roots = { ...manifest.peerDependencies, ...manifest.dependencies, ...manifest.optionalDependencies }
    const protectedRoots = new Set(
      Object.keys(roots).filter(rootName => {
        if (rootName === name) return false
        if (!requested) return true
        const spec = Object.hasOwn(requested.packages, rootName) ? requested.packages[rootName] : undefined
        return (
          spec !== undefined &&
          matchesDirectPin(
            rootName,
            spec,
            lock.packages[`node_modules/${rootName}`],
            requested.registry,
            roots[rootName],
          )
        )
      }),
    )
    const shared = lockedClosure(
      lock.packages,
      [...protectedRoots].map(rootName => `node_modules/${rootName}`),
    )
    const obsoleteRoots = requested ? Object.keys(roots).filter(rootName => !protectedRoots.has(rootName)) : []
    const replaced = lockedClosure(
      lock.packages,
      [name, ...obsoleteRoots].map(rootName => `node_modules/${rootName}`),
    )
    if (requested) {
      for (const root of [manifest, lock.packages['']]) {
        for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta']) {
          if (!root?.[field]) continue
          root[field] = Object.fromEntries(
            Object.entries(root[field]).filter(([rootName]) => protectedRoots.has(rootName)),
          )
        }
      }
    }
    const obsoleteArchives = new Set<string>()
    for (const location of replaced.keys()) {
      if (shared.has(location)) continue
      const pin = lock.packages[location]?.resolved
      if (typeof pin === 'string' && pin.startsWith('file:')) obsoleteArchives.add(pin.slice(5))
      delete lock.packages[location]
    }
    for (const entry of Object.values(lock.packages) as { resolved?: string }[])
      if (entry.resolved?.startsWith('file:')) obsoleteArchives.delete(entry.resolved.slice(5))
    for (const path of files.keys()) {
      const location = packageLocation(path)
      if ((replaced.has(location) && !shared.has(location)) || obsoleteArchives.has(path)) files.delete(path)
    }
  }
  const byLocation = new Map(inspection.packages.map(pkg => [pkg.location, pkg]))
  const selected = new Set<string>()
  function visit(location: string) {
    if (selected.has(location)) return
    selected.add(location)
    Object.values(byLocation.get(location)!.dependencies).forEach(visit)
  }
  visit(root.location)
  const relocate = (location: string) =>
    location === root.location || location.startsWith(root.location + '/')
      ? 'node_modules/' + name + location.slice(root.location.length)
      : location
  let rootArchive: string | undefined
  const copied = new Map<string, Buffer>()
  const retained = new Set<string>()
  for (const location of selected) {
    const entry = { ...sourceLock.packages[location] }
    const dest = relocate(location)
    const previous = lock.packages[dest]
    // The selected environment owns its host. The final npm inspection checks dependency ranges.
    if (battle && previous && byLocation.get(location)?.officialHost) {
      retained.add(location)
      continue
    }
    if (typeof entry.resolved === 'string' && entry.resolved.startsWith('file:')) {
      const bytes = captured.get(entry.resolved.slice(5))
      if (!bytes || typeof entry.integrity !== 'string') throw contentError('ENVIRONMENT_SOURCE_MISSING')
      verifyArchive(bytes, entry.integrity)
      const archive = await readArchiveFiles(bytes, { signal })
      for (const file of groups.get(location) ?? []) {
        if (!archive.get(file.path.slice(location.length + 1))?.equals(file.bytes))
          throw contentError('SOURCE_INTEGRITY_MISMATCH', '已安装文件与锁定的包归档不一致')
      }
      const digest = sha256Hex(bytes)
      const sourcePath = entry.resolved.slice(5)
      const staged = location === root.location && /^candidates\/source-\d+-([a-f0-9]{64})\.tgz$/.exec(sourcePath)
      const targetPath =
        previous &&
        previous.version === entry.version &&
        previous.integrity === entry.integrity &&
        candidateSpec.test(previous.resolved) &&
        files.get(previous.resolved.slice(5))?.equals(bytes)
          ? previous.resolved.slice(5)
          : undefined
      const path = targetPath ?? (staged && staged[1] === digest ? sourcePath : `candidates/${digest}.tgz`)
      if (git && files.has(path) && !files.get(path)!.equals(bytes)) {
        if (previous?.resolved === 'file:' + path && previous.integrity === entry.integrity) files.delete(path)
      }
      copied.set(path, bytes)
      entry.resolved = 'file:' + path
      if (location === root.location) rootArchive = path
    }
    if (
      previous &&
      (previous.version !== entry.version ||
        previous.integrity !== entry.integrity ||
        previous.resolved !== entry.resolved)
    )
      throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT', '目标环境已使用不同的依赖版本或构建产物')
    lock.packages[dest] = entry
  }
  if (!battle && !rootArchive && gitDeclaration === undefined)
    throw contentError('ENVIRONMENT_SOURCE_MISSING', '此内容包没有随环境保存的本地归档')
  for (const [path, bytes] of captured) {
    const location = packageLocation(path)
    if (selected.has(location) && !retained.has(location))
      copied.set(relocate(location) + path.slice(location.length), bytes)
  }
  for (const [path, bytes] of copied) {
    if (files.has(path) && !files.get(path)!.equals(bytes)) throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT')
    files.set(path, bytes)
  }
  manifest.dependencies = {
    ...manifest.dependencies,
    [name]: gitDeclaration ?? (rootArchive ? 'file:' + rootArchive : installedSpec),
  }
  lock.packages[''] = {
    ...lock.packages[''],
    name: manifest.name,
    version: manifest.version,
    dependencies: manifest.dependencies,
  }
  files.set('package.json', Buffer.from(JSON.stringify(manifest)))
  files.set('package-lock.json', Buffer.from(JSON.stringify(lock)))
  // npm's hidden lock describes the previous tree. The root lock owns the merged project.
  files.delete('node_modules/.package-lock.json')
  await writeMaterials(
    destination,
    [...files].map(([path, bytes]) => ({ path, bytes })),
    { signal },
  )
  const merged = await inspectNpmProject(destination, { includeRuleSets: true })
  const mergedByLocation = new Map(merged.packages.map(pkg => [pkg.location, pkg]))
  for (const location of selected) {
    const original = byLocation.get(location)!
    const restored = mergedByLocation.get(relocate(location))
    if (
      !restored ||
      Object.entries(original.dependencies).some(([key, path]) => restored.dependencies[key] !== relocate(path))
    ) {
      throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT', '目标环境会改变这个包的依赖，请调整包版本')
    }
  }
  return { archive: rootArchive, inspection: merged }
}
