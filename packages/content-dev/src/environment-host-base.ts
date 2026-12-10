import { sha256Hex } from '@arcadia-eternity/const'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import semver from 'semver'
import writeFileAtomic from 'write-file-atomic'
import { withShippedEnvironmentProject, withShippedCatalogArchive } from '@arcadia-eternity/pack-loader/node'
import type { EnvironmentDocumentV2 } from './debug-environments.ts'
import { contentError, materialFiles, readJson } from './workspace-materials.ts'
import { isExternalEnvironment } from './environment-workspace.ts'
import { errorCode, isRecord } from './types.ts'

export const hostBaseName = '@arcadia-eternity/data-pack-base'
const baseLocation = 'node_modules/' + hostBaseName
type Material = { path: string; bytes: Buffer }
type Host = { bundledPackageRoot?: string; signal?: AbortSignal; maxBytes?: number; maxFiles?: number }

export function isBaseMaterial(path: string) {
  return ('/' + path.toLowerCase() + '/').includes('/' + baseLocation + '/')
}

/** Transfer only membership of the host base. Rebuild its installation and lock from the receiving host. */
export async function environmentShareMaterials(files: Material[], document: EnvironmentDocumentV2, receiver?: Host) {
  const manifestFile = files.find(file => file.path === 'package.json')!
  const lockFile = files.find(file => file.path === 'package-lock.json')!
  const manifest = JSON.parse(manifestFile.bytes.toString())
  const lock = JSON.parse(lockFile.bytes.toString())
  let hasBase = Object.hasOwn(document.packages, hostBaseName) || document.sources.includes(hostBaseName)
  const candidates = new Set<string>()
  for (const [location, entry] of Object.entries(lock.packages) as [
    string,
    { name?: string; resolved?: string; inBundle?: boolean },
  ][]) {
    if (isBaseMaterial(location)) {
      // An enclosing npm tarball can itself contain the base. Its bytes cannot be split without breaking its integrity.
      if (entry.inBundle)
        throw contentError('BUNDLED_BASE_IN_DEPENDENCY', '请将基础包从第三方包的内嵌依赖中移除后再分享。')
      hasBase = true
      delete lock.packages[location]
    } else if (location && entry.name === hostBaseName) {
      throw contentError('BUNDLED_BASE_ALIAS', '请使用基础包的正式包名。')
    } else if (entry.resolved?.startsWith('file:')) candidates.add(entry.resolved.slice(5))
  }
  // Startup synchronization can leave old base archives with arbitrary candidate filenames.
  const portable = files.filter(
    file => !isBaseMaterial(file.path) && (!file.path.startsWith('candidates/') || candidates.has(file.path)),
  )
  if (!hasBase) return { files: portable, document, usesBase: false }
  const sources = document.sources.filter(name => name !== hostBaseName)
  let version = '*'
  let spec = version
  const materials = portable.filter(
    file => file !== manifestFile && file !== lockFile && file.path !== 'node_modules/.package-lock.json',
  )
  if (receiver) {
    if (!receiver.bundledPackageRoot) throw contentError('BUNDLED_PACKAGE_UNAVAILABLE', '接收端缺少内置基础包。')
    const shipped = await withShippedEnvironmentProject(receiver.bundledPackageRoot, dir =>
      materialFiles(dir, { ...receiver, subtree: baseLocation }),
    )
    const pkg = shipped.find(file => file.path === baseLocation + '/package.json')
    if (!pkg) throw contentError('BUNDLED_PACKAGE_INVALID')
    const installed = JSON.parse(pkg.bytes.toString())
    if (installed.name !== hostBaseName || typeof installed.version !== 'string')
      throw contentError('BUNDLED_PACKAGE_INVALID')
    version = installed.version
    materials.push(...shipped)
    spec = version
    const entry: { name: string; version: string; resolved?: string; integrity?: string } = {
      name: hostBaseName,
      version,
    }
    // Mixed projects use the same local npm candidate as a normal managed installation.
    if (Object.keys(lock.packages).some(location => location && location !== baseLocation)) {
      const bytes = await withShippedCatalogArchive(receiver.bundledPackageRoot, undefined, path => readFile(path))
      const path = 'candidates/base-' + sha256Hex(bytes) + '.tgz'
      spec = 'file:' + path
      entry.resolved = spec
      entry.integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
      materials.push({ path, bytes })
    }
    lock.packages[baseLocation] = entry
  }
  manifest.dependencies = { ...manifest.dependencies, [hostBaseName]: spec }
  if (manifest.arcadiaManagedSources) delete manifest.arcadiaManagedSources[hostBaseName]
  if (manifest.arcadiaEnvironment) manifest.arcadiaEnvironment.sources = sources
  lock.packages[''] = { ...lock.packages[''], dependencies: manifest.dependencies }
  // Version 2 locks may also carry npm's redundant legacy dependency tree.
  if (lock.lockfileVersion === 2) {
    delete lock.dependencies
    lock.lockfileVersion = 3
  }
  materials.push(
    { path: manifestFile.path, bytes: Buffer.from(JSON.stringify(manifest)) },
    { path: lockFile.path, bytes: Buffer.from(JSON.stringify(lock)) },
  )
  return {
    files: materials,
    document: {
      ...document,
      packages: {
        ...document.packages,
        [hostBaseName]: version === '*' ? version : '^' + version,
      },
      sources,
    },
    usesBase: true,
  }
}

/**
 * Earlier hosts managed the base themselves and recorded it as `sources` or as the exact version or
 * archive they staged. Declare the installed release as an ordinary npm range once, so the environment's
 * maintainer updates it like every other dependency.
 */
export async function migrateHostBaseDeclarations(root: string) {
  for (const id of await readdir(join(root, 'environments'))) {
    if (await isExternalEnvironment(root, id)) continue
    const directory = join(root, 'environments', id)
    const text = await readFile(join(directory, 'package.json'), 'utf8').catch(error => {
      if (errorCode(error) !== 'ENOENT' && errorCode(error) !== 'ENOTDIR') throw error
    })
    if (!text) continue
    const manifest = JSON.parse(text)
    const declaration = manifest.arcadiaEnvironment
    if (manifest.arcadiaExternalEnvironment === true || !isRecord(declaration) || !Array.isArray(declaration.sources))
      continue
    const spec = isRecord(manifest.dependencies) ? manifest.dependencies[hostBaseName] : undefined
    const hosted = declaration.sources.includes(hostBaseName)
    if (!hosted && !(typeof spec === 'string' && (spec.startsWith('file:') || semver.valid(spec)))) continue
    const installed = await readJson(join(directory, baseLocation, 'package.json')).catch(error => {
      if (errorCode(error) !== 'ENOENT') throw error
    })
    const version = typeof installed?.version === 'string' ? installed.version : semver.valid(spec)
    if (!version) continue
    manifest.dependencies = { ...manifest.dependencies, [hostBaseName]: '^' + version }
    declaration.sources = declaration.sources.filter((name: unknown) => name !== hostBaseName)
    if (isRecord(manifest.arcadiaManagedSources)) delete manifest.arcadiaManagedSources[hostBaseName]
    const next = JSON.stringify(manifest, null, 2) + '\n'
    await writeFileAtomic(join(directory, 'package.json'), next)
    const lockFile = join(directory, 'package-lock.json')
    const lock = await readJson(lockFile, 16 * 1024 * 1024).catch(error => {
      if (errorCode(error) !== 'ENOENT') throw error
    })
    if (isRecord(lock?.packages) && isRecord(lock.packages[''])) {
      lock.packages[''].dependencies = manifest.dependencies
      await writeFileAtomic(lockFile, JSON.stringify(lock, null, 2) + '\n')
    }
    // The installed content is unchanged, so the prepared receipt moves to the new declaration.
    const receiptFile = join(directory, '.arcadia-prepared.json')
    const receipt = await readJson(receiptFile, 16 * 1024 * 1024).catch(error => {
      if (errorCode(error) !== 'ENOENT') throw error
    })
    if (receipt?.draftRevision === sha256Hex(text)) {
      if (
        isRecord(receipt.document) &&
        isRecord(receipt.document.packages) &&
        Array.isArray(receipt.document.sources)
      ) {
        receipt.document.packages[hostBaseName] = '^' + version
        receipt.document.sources = receipt.document.sources.filter((name: unknown) => name !== hostBaseName)
      }
      await writeFileAtomic(receiptFile, JSON.stringify({ ...receipt, draftRevision: sha256Hex(next) }, null, 2) + '\n')
    }
  }
}
