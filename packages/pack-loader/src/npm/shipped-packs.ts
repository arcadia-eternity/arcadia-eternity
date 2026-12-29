import { sha512 } from '@noble/hashes/sha2.js'
import { gunzipSync } from 'fflate/browser'
import { unpackTar } from 'modern-tar'
import semver from 'semver'
import { validatePackagePath, checkArcadiaVersion } from './manifest'
import { validatePrebuiltEffectModule } from './validate-effect'
import { canonical, digestJson } from '../works/model'
import lock from './shipped/lock.json' with { type: 'json' }

const pins = lock.packages
const base = '@arcadia-eternity/data-pack-base'
type Approval = { environment: unknown; packages: BundledPin[] }
declare const __OFFICIAL_APPROVALS__: Approval[]
export const builtInApprovals: Approval[] = [
  ...(typeof __OFFICIAL_APPROVALS__ === 'undefined' ? [] : __OFFICIAL_APPROVALS__),
  { environment: undefined, packages: pins },
]
const approved = [...builtInApprovals]
type ArchiveLoader = (namespace: string, integrity: string) => Promise<Uint8Array>
const downloaded = new Map<string, Uint8Array>()

function samePins(dependencies: Record<string, string>, selection: BundledPin[]) {
  return (
    Object.keys(dependencies).length === selection.length + 1 &&
    Object.hasOwn(dependencies, base) &&
    selection.every(pin => dependencies[pin.name] === pin.version)
  )
}

export function matchesShippedPacks(dependencies: Record<string, string>) {
  return approved.some(entry => samePins(dependencies, entry.packages))
}

async function fetchBytes(url: string, limit: number, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20000)
  const response = await fetch(url, {
    redirect: 'error',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  })
  if (!response.ok || !response.body) throw Error('OFFICIAL_RELEASE_UNAVAILABLE')
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw Error('OFFICIAL_RELEASE_TOO_LARGE')
    }
    parts.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

// Only an exact release under an official npm identity can extend the built-in trust list.
// Never accept an approval document, URL or registry supplied by an installed project.
async function approveRelease(load: ArchiveLoader, name: string, version: string, signal?: AbortSignal) {
  if (
    !['environment-default', 'environment-training-120', 'environment-random-battle'].some(
      slug => name === '@arcadia-eternity/' + slug,
    ) ||
    !/^\d+\.\d+\.\d+$/.test(version)
  )
    throw Error('INVALID_OFFICIAL_RELEASE')
  const url = 'https://registry.npmjs.org/' + encodeURIComponent(name) + '/' + version
  const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes(url, 2 * 1024 * 1024, signal)))
  const dependencies = manifest.dependencies
  if (
    manifest.name !== name ||
    manifest.version !== version ||
    manifest.deprecated ||
    !semver.valid(dependencies?.[base]) ||
    !manifest.arcadiaEnvironment ||
    Object.keys(dependencies).length !== pins.length + 1 ||
    !pins.every(pin => /^\d+\.\d+\.\d+$/.test(dependencies[pin.name]))
  )
    throw Error('INVALID_OFFICIAL_RELEASE')
  checkArcadiaVersion(name, manifest.engines)
  if (await matchesShippedRecipe({ ...manifest.arcadiaEnvironment, packages: dependencies })) return

  const packages = await Promise.all(
    pins.map(async ({ name, namespace }) => {
      const version = dependencies[name]
      for (const entry of approved) {
        const existing = entry.packages.find(pin => pin.name === name && pin.version === version)
        if (existing) return existing
      }
      const url = 'https://registry.npmjs.org/' + encodeURIComponent(name) + '/' + version
      const pkg = JSON.parse(new TextDecoder().decode(await fetchBytes(url, 2 * 1024 * 1024, signal)))
      if (pkg.name !== name || pkg.version !== version || pkg.deprecated || !pkg.dist)
        throw Error('INVALID_OFFICIAL_RELEASE')
      return { name, namespace, version, resolved: pkg.dist.tarball, integrity: pkg.dist.integrity }
    }),
  )
  const approval: Approval = { environment: manifest.arcadiaEnvironment, packages }
  const pending = new Map<string, Uint8Array>()
  await Promise.all(
    approval.packages.map(async pin => {
      if (
        !/^\d+\.\d+\.\d+$/.test(pin.version) ||
        pin.resolved !==
          'https://registry.npmjs.org/' + pin.name + '/-/' + pin.namespace + '-' + pin.version + '.tgz' ||
        !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pin.integrity)
      )
        throw Error('INVALID_OFFICIAL_RELEASE')
      if (
        approved.some(entry => entry.packages.some(item => item.integrity === pin.integrity)) ||
        downloaded.has(pin.integrity)
      )
        return
      pending.set(pin.integrity, await fetchBytes(pin.resolved, 32 * 1024 * 1024, signal))
    }),
  )
  const reader = createBundledPackReader(load)
  for (const pin of approval.packages) {
    const bytes = pending.get(pin.integrity)
    const [pack] = await (bytes ? createBundledPackReader(async () => bytes) : reader).readBundledPacks([pin])
    if (!pack || !semver.satisfies(dependencies[base], pack.dependencies[base]!)) throw Error('SHIPPED_BASE_MISMATCH')
    const decoder = new TextDecoder()
    const pkg = JSON.parse(decoder.decode(pack.files.get('package.json')))
    validatePrebuiltEffectModule(JSON.parse(decoder.decode(pack.files.get(pkg.arcadia.effectArtifact))), pin.name)
  }
  signal?.throwIfAborted()
  for (const [hash, bytes] of pending) downloaded.set(hash, bytes)
  approved.push(approval)
}

export function canUpgradeShippedPacks(installed: readonly { name: string; version: string; resolved?: string }[]) {
  return approved.some(
    ({ packages }) =>
      installed.length === packages.length &&
      packages.every(pin => {
        const prior = installed.find(pkg => pkg.name === pin.name)
        if (!prior || semver.valid(prior.version) !== prior.version || semver.gt(prior.version, pin.version))
          return false
        const legacy = `https://github.com/arcadia-eternity/${pin.namespace}-pack/releases/download/v${prior.version}/arcadia-eternity-${pin.namespace}-${prior.version}.tgz`
        return prior.resolved === legacy || prior.resolved === pin.resolved.replaceAll(pin.version, prior.version)
      }),
  )
}

export async function matchesShippedRecipe(document: { packages: Record<string, string> }) {
  const { packages, ...environment } = document
  if (
    approved.some(
      entry =>
        entry.environment &&
        samePins(packages, entry.packages) &&
        canonical(entry.environment) === canonical(environment),
    )
  )
    return true
  // The old offline baseline has only fingerprints, no rule documents.
  if (!samePins(packages, pins)) return false
  const legacy = await digestJson({ ...document, packages: { ...packages, [base]: 'workspace:*' } })
  return Object.values(lock.recipes).includes(legacy)
}

export type BundledPin = { name: string; version: string; integrity: string; namespace: string; resolved: string }

async function verifiedArchive(pin: BundledPin, load: ArchiveLoader) {
  const bytes = downloaded.get(pin.integrity) ?? (await load(pin.namespace, pin.integrity))
  if ('sha512-' + btoa(String.fromCharCode(...sha512(bytes))) !== pin.integrity)
    throw Error('SHIPPED_INTEGRITY_MISMATCH: ' + pin.name)
  return bytes
}

/** Return only the original archives selected by this npm lock. Never resolve a new release. */
export function readApprovedArchives(
  load: ArchiveLoader,
  packages: Record<string, { version?: string; resolved?: string; integrity?: string }>,
) {
  const selected = new Map<string, BundledPin>()
  for (const { packages: pins } of approved) {
    for (const pin of pins) {
      const entry = packages['node_modules/' + pin.name]
      if (entry?.version === pin.version && entry.resolved === pin.resolved && entry.integrity === pin.integrity)
        selected.set(pin.integrity, pin)
    }
  }
  return Promise.all([...selected.values()].map(pin => verifiedArchive(pin, load)))
}

// The web build supplies local asset bytes. Node and bundled CLIs keep their
// embedded archives. Both paths verify the exact same pins before unpacking.
export function createBundledPackReader(load: ArchiveLoader) {
  function loadOfficialApproval(name: string, version: string, signal?: AbortSignal) {
    return approveRelease(load, name, version, signal)
  }
  async function readShippedPacks(dependencies: Record<string, string>) {
    const entry = approved.find(item => samePins(dependencies, item.packages))
    if (!entry) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
    return readBundledPacks(entry.packages)
  }
  async function readBundledPacks<T extends BundledPin>(packs: readonly T[]) {
    return Promise.all(
      packs.map(async pin => {
        const bytes = await verifiedArchive(pin, load)
        const files = new Map<string, Uint8Array>()
        for (const { header, data } of await unpackTar(gunzipSync(bytes), { strict: true })) {
          const path = header.name.slice('package/'.length)
          if (header.type !== 'file' || !data || !header.name.startsWith('package/') || files.has(path))
            throw Error('SHIPPED_ARCHIVE_INVALID: ' + pin.name)
          validatePackagePath(path)
          files.set(path, data)
        }
        const manifest = JSON.parse(new TextDecoder().decode(files.get('package.json')))
        if (
          manifest.name !== pin.name ||
          manifest.version !== pin.version ||
          !manifest.arcadia?.effectArtifact ||
          manifest.arcadia.namespace !== pin.namespace ||
          Object.keys(manifest.dependencies).length !== 1 ||
          !manifest.dependencies[base]
        )
          throw Error('SHIPPED_MANIFEST_INVALID: ' + pin.name)
        checkArcadiaVersion(pin.name, manifest.engines)
        return { ...pin, files, dependencies: manifest.dependencies as Record<string, string> }
      }),
    )
  }

  return { readShippedPacks, readBundledPacks, loadOfficialApproval }
}
