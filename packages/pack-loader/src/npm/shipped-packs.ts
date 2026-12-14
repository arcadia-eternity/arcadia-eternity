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
  'golden-zodiac-community': () => import('./shipped/golden-zodiac.tgz'),
  'seven-purgatories-community': () => import('./shipped/seven-purgatories.tgz'),
  'celestial-guardians-community': () => import('./shipped/celestial-guardians.tgz'),
  'northern-spirit-beasts-community': () => import('./shipped/northern-spirit-beasts.tgz'),
  'southern-soul-beasts-community': () => import('./shipped/southern-soul-beasts.tgz'),
  'joseph-community': () => import('./shipped/joseph.tgz'),
}

export function matchesShippedPacks(dependencies: Record<string, string>) {
  return (
    Object.keys(dependencies).length === pins.length + 1 &&
    Object.hasOwn(dependencies, base) &&
    pins.every(pin => dependencies[pin.name] === pin.resolved)
  )
}

export function canUpgradeShippedPacks(installed: readonly { name: string; version: string; resolved?: string }[]) {
  return (
    installed.length === pins.length &&
    pins.every(pin => {
      const prior = installed.find(pkg => pkg.name === pin.name)
      return (
        prior &&
        semver.valid(prior.version) === prior.version &&
        semver.lte(prior.version, pin.version) &&
        prior.resolved === pin.resolved.replaceAll(pin.version, prior.version)
      )
    })
  )
}

export async function matchesShippedRecipe(document: { packages: Record<string, string> }) {
  return (
    matchesShippedPacks(document.packages) &&
    (await digestJson({ ...document, packages: { ...document.packages, [base]: 'workspace:*' } })) === lock.recipe
  )
}

export async function readShippedPacks(dependencies: Record<string, string>) {
  if (!matchesShippedPacks(dependencies)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
  return unpackPins(pins)
}

export function readExpeditionPacks() {
  const releases = [
    [
      'northern-spirit-beasts',
      '0.1.1',
      'ByJvUp+jotmCMcSPqOuw5SopmtNTmXraN0TfAvKOCf33hFztA7RhHY6oPZTYzijlllPgD1+8q+J+pjhVulwGZQ==',
    ],
    [
      'southern-soul-beasts',
      '0.1.3',
      'v5wd+F9okxacaW71cxU6V2MHk4RJScjLz1a8Hi6Q1bpqOIUKXF81qC0MuycufhGKwY8unYO+SnuaE27iTbJI4g==',
    ],
    ['joseph', '0.1.4', 'aGINE6OE3xpdhbo//tUMp/2cEp3uk6JYacMjj1mH3dve8fKSEkbpTPu8bl8Rd9OZL92wbcL5FbJmzcGykDRM+A=='],
  ]
  return unpackPins(
    releases.map(([project, version, digest]) => {
      const namespace = `${project}-community`
      const name = `@arcadia-eternity/${namespace}`
      const resolved = `https://github.com/arcadia-eternity/${namespace}-pack/releases/download/v${version}/arcadia-eternity-${namespace}-${version}.tgz`
      return { name, version, namespace, resolved, integrity: 'sha512-' + digest }
    }),
  )
}

async function unpackPins<Pin extends Omit<(typeof pins)[number], 'commit'>>(selected: Pin[]) {
  return Promise.all(
    selected.map(async pin => {
      const encoded = (await archives[pin.namespace]()).default
      const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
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
