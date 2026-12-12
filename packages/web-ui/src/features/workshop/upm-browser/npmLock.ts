import { satisfies, validRange } from 'semver'
import {
  defaultWorkshopFetch,
  isExactVersion,
  isNpmName,
  parseDependencySpec,
  parseLockedGit,
  satisfiesSpec,
} from '@arcadia-eternity/pack-loader/workshop'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { browserNpmArchiveUrl } from '@/services/packageSources'
import type { readWebInstallation } from '@/services/webInstallation'
import type { RootManifest } from 'upm/resolver'
import type { ReportProgress } from '../../content/installProgress'
import type { Json } from '@arcadia-eternity/pack-loader/native'
import type { WorkshopGraphPackage, WorkshopInstallTarget } from '@arcadia-eternity/pack-loader/workshop'
import { archiveIntegrity, unpackPackageArchive } from '../packageArchive'
import { fetchGitFiles } from './github'

export const baseName = '@arcadia-eternity/data-pack-base'
export const baseLocation = 'node_modules/' + baseName
export const hostArchive = 'file:host-base.tgz'
export const candidateArchive = /^file:candidates\/[\w.-]+\.tgz$/
export const dependencyFields = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const
export type BrowserPackageTarget = WorkshopInstallTarget & { dependencySpec?: string }

export interface Manifest extends RootManifest {
  name: string
  version: string
  engines?: Json
  arcadia?: unknown
  arcadiaDisplayName?: unknown
  arcadiaSkins?: unknown
  arcadiaSkinDependencies?: unknown
  arcadiaEnvironment?: { schemaVersion: number; rules?: unknown; requires?: unknown; sources: string[] }
}
export interface BrowserPackage {
  location: string
  manifest: Manifest
  resolved: string
  integrity?: string
  dependencies: Record<string, string>
  read(path: string): Promise<Uint8Array>
  readJson(path: string): Promise<unknown>
}
export interface BrowserInstallation {
  base?: Awaited<ReturnType<typeof readWebInstallation>>
  lockfile?: string
  root: Manifest
  readRecipe?: (path: string) => Promise<Uint8Array>
  packages: Map<string, BrowserPackage>
  transferFiles?: Map<string, Uint8Array>
  graph: WorkshopGraphPackage[]
}

export const installLimit = 128 * 1024 * 1024
export const archiveLimit = 32 * 1024 * 1024
const sri = /^sha512-[A-Za-z0-9+/]{86}==$/

export type Pin = Partial<Manifest> & {
  resolved?: string
  integrity?: string
  link?: boolean
  dev?: boolean
  optional?: boolean
  os?: string[]
  cpu?: string[]
  libc?: string[]
}
export type NpmLock = { lockfileVersion: number; packages: Record<string, Pin> }

export function decodeJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

export function packageReader(files: ReadonlyMap<string, Uint8Array>) {
  async function read(path: string) {
    validatePackagePath(path)
    const bytes = files.get(path)
    if (!bytes) throw new Error('发行包缺少文件：' + path)
    return bytes
  }
  return { read, readJson: async (path: string) => decodeJson(await read(path)) }
}

export function packageManifest(bytes?: Uint8Array): Manifest {
  if (!bytes || bytes.length > 1024 * 1024) throw new Error('工坊 package.json 缺失或过大')
  const value = decodeJson(bytes) as Manifest
  if (!isNpmName(value?.name) || !isExactVersion(value?.version)) throw new Error('工坊包身份无效')
  return value
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function checkBase(manifest: Partial<Manifest>, version: string) {
  for (const field of dependencyFields) {
    const spec = manifest[field]?.[baseName]
    if (spec !== undefined && (!validRange(spec) || !satisfies(version, spec)))
      throw new Error('工坊版本或来源与已安装的基础包不符')
  }
}

export function dependencyEntries(manifest: Partial<Manifest>) {
  const entries = new Map<string, { name: string; spec: string; optional: boolean; peer: boolean }>()
  for (const field of [...dependencyFields].reverse()) {
    const map = manifest[field]
    if (map !== undefined && !record(map)) throw new Error('工坊依赖声明无效')
    for (const [name, spec] of Object.entries(map ?? {})) {
      if (!isNpmName(name) || typeof spec !== 'string' || !spec.trim()) throw new Error('无效的 npm 依赖：' + name)
      const peer = field === 'peerDependencies'
      if (
        field === 'dependencies' &&
        manifest.optionalDependencies &&
        Object.hasOwn(manifest.optionalDependencies, name)
      )
        continue
      entries.set(name, {
        name,
        spec,
        peer,
        optional:
          field === 'optionalDependencies' || (peer && manifest.peerDependenciesMeta?.[name]?.optional === true),
      })
    }
  }
  return [...entries.values()]
}

export function readNpmLock(text: string) {
  if (text.length > 16 * 1024 * 1024) throw new Error('环境锁文件过大')
  const lock = JSON.parse(text) as NpmLock
  if (![2, 3].includes(lock?.lockfileVersion) || !record(lock.packages) || !record(lock.packages['']))
    throw new Error('环境的 npm 锁文件无效')
  for (const [location, pin] of Object.entries(lock.packages)) {
    if (!record(pin) || pin.link) throw new Error('环境锁文件含无效包：' + location)
    dependencyEntries(pin)
    if (!location) continue
    const names = location.split(/(?:^|\/)node_modules\//)
    if (
      names.shift() !== '' ||
      !names.length ||
      names.length > 64 ||
      !names.every(isNpmName) ||
      !isNpmName(pin.name ?? names.at(-1)) ||
      !isExactVersion(pin.version) ||
      typeof pin.resolved !== 'string' ||
      (!parseLockedGit(pin.resolved) &&
        (!sri.test(pin.integrity ?? '') ||
          !(
            candidateArchive.test(pin.resolved) ||
            (location === baseLocation && pin.resolved === hostArchive) ||
            parseDependencySpec(pin.resolved)?.type === 'tarball'
          )))
    )
      throw new Error('环境锁文件含无效来源：' + location)
  }
  return lock
}

function dependencyMap(row: Partial<Manifest>, field: (typeof dependencyFields)[number]) {
  return Object.entries(row[field] ?? {})
    .filter(([name]) => field !== 'dependencies' || !Object.hasOwn(row.optionalDependencies ?? {}, name))
    .sort()
}

export function sameDependencies(a: Partial<Manifest>, b: Partial<Manifest>) {
  return (
    dependencyFields.every(
      field => JSON.stringify(dependencyMap(a, field)) === JSON.stringify(dependencyMap(b, field)),
    ) && JSON.stringify(optionalPeers(a)) === JSON.stringify(optionalPeers(b))
  )
}

function optionalPeers(row: Partial<Manifest>) {
  return Object.keys(row.peerDependencies ?? {})
    .filter(name => row.peerDependenciesMeta?.[name]?.optional === true)
    .sort()
}

function parentLocation(location: string) {
  const index = location.lastIndexOf('/node_modules/')
  return index < 0 ? '' : location.slice(0, index)
}

function fits(name: string, spec: string, actual: BrowserPackage, local: boolean) {
  const { version, name: real } = actual.manifest
  if (candidateArchive.test(spec)) return local && actual.resolved === spec && name === real
  if (spec.startsWith('npm:')) {
    const alias = /^(.*?)(?:@([^@]+))?$/.exec(spec.slice(4))
    return !!alias && alias[1] === real && (!validRange(alias[2] ?? '*') || satisfies(version, alias[2] ?? '*'))
  }
  if (name !== real) return false
  return satisfiesSpec(version, spec, actual.resolved) || (!parseDependencySpec(spec) && /^[\w.-]+$/.test(spec))
}

function compatible(values: string[] | undefined, current: string) {
  if (values === undefined) return true
  if (!Array.isArray(values) || !values.every(value => typeof value === 'string')) throw new Error('环境锁平台声明无效')
  return !values.includes('!' + current) && (values.every(value => value.startsWith('!')) || values.includes(current))
}

/** Keep npm's logical paths and nearest-dependency lookup for already published graphs. */
export async function replayNpmLock(
  lock: NpmLock,
  manifest: Partial<Manifest>,
  host: { version: string; integrity: string; files?: Map<string, Uint8Array<ArrayBuffer>> } | undefined,
  recipe: ReadonlyMap<string, Uint8Array<ArrayBuffer>> | undefined,
  signal: AbortSignal,
  provided?: ReadonlyMap<string, Map<string, Uint8Array>> | ((location: string) => Map<string, Uint8Array>),
  report?: ReportProgress,
) {
  const packages = new Map<string, BrowserPackage>()
  const transferFiles = new Map<string, Uint8Array>()
  const direct: Record<string, string> = Object.create(null)
  const downloaded = new Map<string, Map<string, Uint8Array>>()
  let remaining = installLimit
  let count = 0
  async function readFiles(pin: Pin, location: string) {
    const source = pin.resolved!
    const key = typeof provided === 'function' ? location : source + '\n' + (pin.integrity ?? '')
    const held = downloaded.get(key)
    if (held) return held
    let files = typeof provided === 'function' ? provided(location) : provided?.get(key)
    if (!files && parseLockedGit(source)) files = await fetchGitFiles(source, signal)
    if (!files) {
      const archive = candidateArchive.test(source)
        ? recipe?.get(source.slice(5))
        : await defaultWorkshopFetch(browserNpmArchiveUrl(source), Math.min(remaining, archiveLimit), signal)
      if (!archive || archive.byteLength > archiveLimit) throw new Error('工坊归档缺失或过大：' + source)
      if ((await archiveIntegrity(archive)) !== pin.integrity) throw new Error('工坊归档校验失败：' + source)
      remaining -= archive.byteLength
      files = await unpackPackageArchive(archive, remaining)
    }
    for (const bytes of files.values()) remaining -= bytes.byteLength
    count += files.size
    if (remaining < 0 || count > 50_000) throw new Error('工坊安装内容过大')
    downloaded.set(key, files)
    return files
  }

  function locate(parent: string, name: string) {
    for (let location = parent; ; location = parentLocation(location)) {
      const candidate = (location ? location + '/' : '') + 'node_modules/' + name
      if (candidate === baseLocation || Object.hasOwn(lock.packages, candidate)) return candidate
      if (!location) return undefined
    }
  }

  async function visit(location: string): Promise<BrowserPackage | undefined> {
    const existing = packages.get(location)
    if (existing) return existing
    if (location === baseLocation) {
      if (!host) return undefined
      const pin = lock.packages[location]
      if (pin && pin.version !== host.version) throw new Error('锁定的基础包与已安装版本不符')
      const row: BrowserPackage = {
        location,
        manifest: host.files
          ? packageManifest(host.files.get('package.json'))
          : { name: baseName, version: host.version },
        resolved: hostArchive,
        integrity: host.integrity,
        dependencies: {},
        ...packageReader(host.files ?? new Map()),
      }
      packages.set(location, row)
      return row
    }
    const pin = lock.packages[location]
    if (pin.dev) return undefined
    if (!compatible(pin.os, 'linux') || !compatible(pin.cpu, 'wasm32') || !compatible(pin.libc, 'glibc')) {
      if (pin.optional) return undefined
      throw new Error('工坊依赖不支持浏览器平台：' + location)
    }
    if (packages.size >= 300) throw new Error('工坊包过多')
    report?.({ stage: 'acquiring', name: location.split('node_modules/').at(-1) })
    const files = await readFiles(pin, location)
    for (const [path, bytes] of files) transferFiles.set(location + '/' + path, bytes)
    if (pin.resolved && candidateArchive.test(pin.resolved)) {
      const path = pin.resolved.slice(5)
      const bytes = recipe?.get(path)
      if (!bytes || (await archiveIntegrity(bytes)) !== pin.integrity)
        throw Error('本地依赖归档与锁定摘要不符：' + path)
      transferFiles.set(path, bytes)
    }
    const raw = packageManifest(files.get('package.json'))
    const name = location.split(/(?:^|\/)node_modules\//).at(-1)
    if (
      raw.name === baseName ||
      raw.name !== (pin.name ?? name) ||
      raw.version !== pin.version ||
      !sameDependencies(raw, pin)
    )
      throw new Error('包身份或依赖与 npm 锁文件不一致：' + location)
    if (host) checkBase(raw, host.version)
    const row: BrowserPackage = {
      location,
      manifest: raw,
      resolved: pin.resolved!,
      integrity: pin.integrity,
      dependencies: Object.create(null) as Record<string, string>,
      ...packageReader(files),
    }
    packages.set(location, row)
    await edges(location, raw, row.dependencies)
    return row
  }

  async function edges(parent: string, raw: Partial<Manifest>, output: Record<string, string>) {
    for (const { name, spec, peer, optional } of dependencyEntries(raw)) {
      const location = locate(peer && parent ? parentLocation(parent) : parent, name)
      const actual = location && (await visit(location))
      if (!actual && optional) continue
      // A nested npm lock can pin a recipe archive for a regular semver edge.
      if (!actual || !(fits(name, spec, actual, !parent) || (name === baseName && spec === hostArchive && !parent)))
        throw new Error('环境锁定依赖未满足：' + name)
      output[name] = actual.location
    }
  }
  if (host) await visit(baseLocation)
  await edges('', manifest, direct)
  const selected: NpmLock = { lockfileVersion: 3, packages: { '': manifest } }
  const ordered = new Map([...packages].sort(([a], [b]) => (a < b ? -1 : 1)))
  for (const [location, row] of ordered) {
    selected.packages[location] =
      location === baseLocation && host
        ? { version: host.version, resolved: hostArchive, integrity: row.integrity }
        : lock.packages[location]
  }
  return { packages: ordered, direct, lockfile: JSON.stringify(selected), transferFiles }
}
