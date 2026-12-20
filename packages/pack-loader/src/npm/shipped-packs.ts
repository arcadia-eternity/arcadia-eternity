import { sha512 } from '@noble/hashes/sha2.js'
import { gunzipSync } from 'fflate/browser'
import { unpackTar } from 'modern-tar'
import semver from 'semver'
import { validatePackagePath } from './manifest'
import { digestJson } from '../works/model'
import lock from './shipped/lock.json' with { type: 'json' }

const pins = lock.packages
const base = '@arcadia-eternity/data-pack-base'
const archives: Record<string, () => Promise<{ default: string }>> = {
  'expedition-phantom': () => import('./shipped/expedition-phantom.tgz'),
  'joseph-community': () => import('./shipped/joseph.tgz'),
  'northern-spirit-beasts-community': () => import('./shipped/northern-spirit-beasts.tgz'),
  'southern-soul-beasts-community': () => import('./shipped/southern-soul-beasts.tgz'),
  'golden-zodiac-community': () => import('./shipped/golden-zodiac.tgz'),
  'seven-purgatories-community@0.1.7': () => import('./shipped/seven-purgatories-0.1.7.tgz'),
  'seven-purgatories-community': () => import('./shipped/seven-purgatories.tgz'),
  'celestial-guardians-community': () => import('./shipped/celestial-guardians.tgz'),
}

export function matchesShippedPacks(dependencies: Record<string, string>) {
  return (
    Object.keys(dependencies).length === pins.length + 1 &&
    Object.hasOwn(dependencies, base) &&
    pins.every(pin => dependencies[pin.name] === pin.version)
  )
}

export function canUpgradeShippedPacks(installed: readonly { name: string; version: string; resolved?: string }[]) {
  return (
    installed.length === pins.length &&
    pins.every(pin => {
      const prior = installed.find(pkg => pkg.name === pin.name)
      if (!prior || semver.valid(prior.version) !== prior.version || semver.gt(prior.version, pin.version)) return false
      const legacy = `https://github.com/arcadia-eternity/${pin.namespace}-pack/releases/download/v${prior.version}/arcadia-eternity-${pin.namespace}-${prior.version}.tgz`
      return prior.resolved === legacy || prior.resolved === pin.resolved.replaceAll(pin.version, prior.version)
    })
  )
}

export async function matchesShippedRecipe(document: { packages: Record<string, string> }) {
  return (
    matchesShippedPacks(document.packages) &&
    Object.values(lock.recipes).includes(
      await digestJson({ ...document, packages: { ...document.packages, [base]: 'workspace:*' } }),
    )
  )
}

type BundledPin = { name: string; version: string; integrity: string; namespace: string; resolved: string }

// The web build supplies local asset bytes. Node and bundled CLIs keep their
// embedded archives. Both paths verify the exact same pins before unpacking.
export function createBundledPackReader(load: (namespace: string) => Promise<Uint8Array>) {
  async function readShippedPacks(dependencies: Record<string, string>) {
    if (!matchesShippedPacks(dependencies)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
    return readBundledPacks(pins)
  }
  async function readBundledPacks<T extends BundledPin>(packs: readonly T[]) {
    return Promise.all(
      packs.map(async pin => {
        // Expedition can pin a different release from the built-in multiplayer environments.
        const versioned = pin.namespace + '@' + pin.version
        const bytes = await load(Object.hasOwn(archives, versioned) ? versioned : pin.namespace)
        if ('sha512-' + btoa(String.fromCharCode(...sha512(bytes))) !== pin.integrity)
          throw Error('SHIPPED_INTEGRITY_MISMATCH: ' + pin.name)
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
        return { ...pin, files, dependencies: manifest.dependencies as Record<string, string> }
      }),
    )
  }

  return { readShippedPacks, readBundledPacks }
}

async function embeddedArchive(namespace: string) {
  if (!Object.hasOwn(archives, namespace)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
  const encoded = (await archives[namespace]()).default
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
}

// Build tools can stage the original compressed bytes without repacking them.
export function readEmbeddedArchives() {
  return Promise.all(
    Object.keys(archives).map(async namespace => ({ namespace, bytes: await embeddedArchive(namespace) })),
  )
}

export function readShippedPacks(dependencies: Record<string, string>) {
  return createBundledPackReader(embeddedArchive).readShippedPacks(dependencies)
}

export function readBundledPacks<T extends BundledPin>(packs: readonly T[]) {
  return createBundledPackReader(embeddedArchive).readBundledPacks(packs)
}
