import type { EnvironmentExport, EnvironmentImportProbe } from '@arcadia-eternity/content-sdk/management-workspace'
import {
  externalDependency,
  fileDigest,
  packageLocation,
  sourceFor,
  validMaterialPath,
  type ArchiveReference,
} from '@arcadia-eternity/content-sdk/environment-transfer'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { defaultWorkshopFetch, parseLockedGit } from '@arcadia-eternity/pack-loader/workshop'
import {
  listBrowserEnvironments,
  listBrowserPackages,
  readBrowserPackage,
  readBrowserInstallation,
} from '@/services/browserWorkshopLibrary'
import { browserNpmArchiveUrl } from '@/services/packageSources'
import { archiveIntegrity, unpackPackageArchive } from './packageArchive'
import { fetchGitFiles } from './upm-browser/github'
import {
  archiveLimit,
  baseLocation,
  candidateArchive,
  installLimit,
  readNpmLock,
  type NpmLock,
} from './upm-browser/npmLock'

type Files = Map<string, Uint8Array>
const basePath = (path: string) => ('/' + path.toLowerCase() + '/').includes('/' + baseLocation + '/')
const invalid = () => new Error('环境文件与依赖锁不一致')

export function base64(bytes: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 16384)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384))
  return btoa(binary)
}

function decode(data: string) {
  if (typeof data !== 'string' || data.length > installLimit) throw invalid()
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let offset = 0; offset < bytes.length; offset++) bytes[offset] = binary.charCodeAt(offset)
  return bytes
}

function portableLock(bytes: Uint8Array) {
  const lock = JSON.parse(new TextDecoder().decode(bytes)) as NpmLock
  for (const location of Object.keys(lock.packages)) if (basePath(location)) delete lock.packages[location]
  return readNpmLock(JSON.stringify(lock))
}

function checkedReference(lock: NpmLock, ref: ArchiveReference) {
  const source = sourceFor(lock, ref.location)
  if (
    !source ||
    ref.bundledBase ||
    !Array.isArray(ref.paths) ||
    !ref.paths.length ||
    ref.paths.length > 50000 ||
    new Set(ref.paths).size !== ref.paths.length ||
    !/^[a-f0-9]{64}$/.test(ref.digest)
  )
    throw invalid()
  const expected = externalDependency(source, ref.location)
  const supplied = ref.external
  if (
    expected
      ? !supplied ||
        expected.name !== supplied.name ||
        expected.version !== supplied.version ||
        expected.integrity !== supplied.integrity ||
        expected.manual !== supplied.manual
      : supplied !== undefined
  )
    throw invalid()
  for (const path of ref.paths) {
    validatePackagePath(path)
    if (!validMaterialPath(ref.location + '/' + path)) throw invalid()
  }
  return source
}

function match(ref: ArchiveReference, read: (path: string) => Uint8Array | undefined) {
  const files: { path: string; bytes: Uint8Array }[] = []
  for (const path of ref.paths) {
    const bytes = read(path)
    if (!bytes) return
    files.push({ path: ref.location + '/' + path, bytes })
  }
  if (fileDigest(files) === ref.digest) return files
}

async function installedFiles(refs: ArchiveReference[]) {
  const remaining = new Set(refs.filter(ref => ref.external))
  const reused = new Map<ArchiveReference, NonNullable<ReturnType<typeof match>>>()
  if (!remaining.size) return reused
  for (const pkg of await listBrowserPackages()) {
    if (!remaining.size) return reused
    if (!pkg.graph.some(item => [...remaining].some(ref => ref.external!.integrity === item.integrity))) continue
    const tree = await readBrowserPackage(pkg.id)
    for (const item of tree.packages) {
      for (const ref of remaining) {
        if (item.integrity !== ref.external!.integrity) continue
        const found = match(ref, path => item.files.get(path))
        if (!found) continue
        reused.set(ref, found)
        remaining.delete(ref)
      }
    }
  }
  if (!remaining.size) return reused
  for (const info of await listBrowserEnvironments()) {
    if (!remaining.size) break
    if (
      !info.packages.some(pkg =>
        [...remaining].some(ref => ref.external!.name === pkg.name && ref.external!.version === pkg.version),
      )
    )
      continue
    const { material } = await readBrowserInstallation(info.id)
    if (!material.lockfile || !material.transferFiles) continue
    const lock = readNpmLock(material.lockfile)
    for (const ref of remaining) {
      for (const [location, pin] of Object.entries(lock.packages)) {
        if (!location || pin.integrity !== ref.external!.integrity) continue
        const found = match(ref, path => material.transferFiles!.get(location + '/' + path))
        if (!found) continue
        reused.set(ref, found)
        remaining.delete(ref)
        break
      }
    }
  }
  return reused
}

export async function missingBrowserArchives(probe: EnvironmentImportProbe) {
  const lock = portableLock(decode(probe.lock.data))
  for (const ref of probe.archives) checkedReference(lock, ref)
  const reused = await installedFiles(probe.archives)
  return probe.archives.flatMap(ref => (reused.has(ref) ? [] : [ref.external!.integrity]))
}

async function readArchive(bytes: Uint8Array<ArrayBuffer> | null, integrity: string, remaining: number) {
  if (!bytes || bytes.length > archiveLimit || (await archiveIntegrity(bytes)) !== integrity)
    throw Error('内容包归档与锁定摘要不符')
  return unpackPackageArchive(bytes, remaining)
}

export async function expandBrowserMaterials(bundle: EnvironmentExport, allowDownload: boolean) {
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const seen = new Set<string>()
  let remaining = installLimit
  function add(path: string, bytes: Uint8Array<ArrayBuffer>) {
    const alias = path.toLowerCase()
    if (!validMaterialPath(path) || seen.has(alias) || files.size >= 50000 || (remaining -= bytes.byteLength) < 0)
      throw invalid()
    seen.add(alias)
    files.set(path, bytes)
  }
  for (const { path, data } of bundle.files) {
    if (basePath(path) || path === 'node_modules/.package-lock.json') continue
    const location = packageLocation(path)
    validatePackagePath(location ? path.slice(location.length + 1) : path)
    if (
      !location &&
      !['package.json', 'package-lock.json'].includes(path) &&
      !candidateArchive.test('file:' + path) &&
      !/^skins\/\d+\/(skins\.json|assets\/.+)$/.test(path)
    )
      throw invalid()
    add(path, decode(data))
  }
  const lockBytes = files.get('package-lock.json')
  if (!lockBytes || !files.has('package.json')) throw invalid()
  const lock = portableLock(lockBytes)
  const refs = (bundle.archives ?? []).filter(ref => !basePath(ref.location))
  const locations = new Set<string>()
  let count = files.size
  for (const ref of refs) {
    checkedReference(lock, ref)
    if (locations.has(ref.location) || (count += ref.paths.length) > 50000) throw invalid()
    locations.add(ref.location)
  }
  const reused = await installedFiles(
    refs.filter(ref => !ref.external || !Object.hasOwn(bundle.suppliedArchives ?? {}, ref.external.integrity)),
  )
  const signal = AbortSignal.timeout(180000)
  for (const ref of refs) {
    const source = sourceFor(lock, ref.location)!
    let expanded = reused.get(ref)
    if (!expanded) {
      const supplied = bundle.suppliedArchives?.[source.integrity]
      const bytes = !ref.external
        ? files.get(source.resolved.slice(5))
        : supplied !== undefined
          ? decode(supplied)
          : allowDownload && !ref.external.manual
            ? await defaultWorkshopFetch(browserNpmArchiveUrl(source.resolved), archiveLimit, signal)
            : undefined
      if (!bytes) throw Error('请补充依赖归档：' + ref.location)
      const archive = await readArchive(bytes, source.integrity, remaining)
      expanded = match(ref, path => archive.get(path))
      if (!expanded) throw Error('依赖文件摘要不匹配：' + ref.location)
    }
    for (const { path, bytes } of expanded) add(path, new Uint8Array(bytes))
  }
  const packages = new Map<string, Files>()
  for (const [path, bytes] of files) {
    const location = packageLocation(path)
    if (!location) continue
    if (!Object.hasOwn(lock.packages, location)) throw invalid()
    const group = packages.get(location) ?? new Map()
    group.set(path.slice(location.length + 1), bytes)
    packages.set(location, group)
  }
  return { lock, files, packages }
}

export async function exportGroups(lock: NpmLock, files: Files) {
  const groups = new Map<string, { path: string; bytes: Uint8Array }[]>()
  for (const [path, bytes] of files) {
    if (!validMaterialPath(path)) throw invalid()
    const location = packageLocation(path)
    const group = groups.get(location) ?? []
    group.push({ path, bytes })
    groups.set(location, group)
  }
  const signal = AbortSignal.timeout(180000)
  let remaining = installLimit
  for (const [location, pin] of Object.entries(lock.packages)) {
    if (!location || groups.has(location)) continue
    const source = sourceFor(lock, location)
    const external = source && externalDependency(source, location)
    const restored =
      source && external && !external.manual
        ? await readArchive(
            await defaultWorkshopFetch(browserNpmArchiveUrl(source.resolved), archiveLimit, signal),
            source.integrity,
            remaining,
          )
        : pin.resolved && parseLockedGit(pin.resolved)
          ? await fetchGitFiles(pin.resolved, signal)
          : undefined
    if (!restored) throw Error('旧环境缺少依赖文件，请重新安装：' + location)
    groups.set(
      location,
      [...restored].map(([path, bytes]) => {
        if ((remaining -= bytes.length) < 0) throw Error('环境文件过大')
        return { path: location + '/' + path, bytes }
      }),
    )
  }
  return groups
}
