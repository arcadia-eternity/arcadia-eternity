import loader from '../package.json' with { type: 'json' }
import { createHash, randomUUID } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'
import { unpackTar } from 'modern-tar'
import semver from 'semver'
import { packPhantom } from './pack-phantom.mjs'

const root = new URL('../src/npm/shipped/', import.meta.url)
const recipePath = new URL('../../expedition/standard-packages.json', import.meta.url)
const recipe = JSON.parse(await readFile(recipePath, 'utf8'))
const lock = JSON.parse(await readFile(new URL('lock.json', root), 'utf8'))
const digest = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64')

async function save(file, bytes) {
  const temp = new URL(file.href + '.' + randomUUID() + '.tmp')
  try {
    await writeFile(temp, bytes)
    await rename(temp, file)
  } finally {
    await rm(temp, { force: true })
  }
}

async function prepare(pin, suffix = '') {
  const { namespace, name, version, resolved, integrity } = pin
  const slug = namespace.replace(/-community$/, '')
  if (
    !/^[a-z0-9-]+-community$/.test(namespace) ||
    name !== '@arcadia-eternity/' + namespace ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    resolved !== `https://registry.npmjs.org/${name}/-/${namespace}-${version}.tgz`
  )
    throw Error('Unexpected bundled package source: ' + name)
  const file = new URL(slug + suffix + '.tgz', root)
  const cached = await readFile(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (cached && digest(cached) === integrity) return cached
  for (let i = 0; i < 3; i++) {
    try {
      const response = await fetch(resolved, { signal: AbortSignal.timeout(45000), redirect: 'error' })
      if (!response.ok) throw Error('HTTP ' + response.status)
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (digest(bytes) !== integrity) throw Error('SHA-512 mismatch')
      await save(file, bytes)
      return bytes
    } catch (error) {
      if (i === 2) throw Error(`Cannot prepare ${name}@${version}: ${error.message}`, { cause: error })
      await delay(1000 * (i + 1))
    }
  }
}

// Expedition uses the namespace-addressed asset. Retain older official versions by integrity.
const pins = new Map()
for (const pin of recipe.extensions) {
  if (pin.namespace === 'expedition-phantom') continue
  const previous = pins.get(pin.namespace)
  if (
    previous &&
    (previous.integrity !== pin.integrity || previous.version !== pin.version || previous.resolved !== pin.resolved)
  )
    throw Error('Conflicting bundled versions: ' + pin.namespace)
  pins.set(pin.namespace, pin)
}

for (const legacy of lock.packages) {
  const primary = pins.get(legacy.namespace)
  if (!primary) pins.set(legacy.namespace, legacy)
  else if (primary.version === legacy.version && primary.integrity !== legacy.integrity)
    throw Error('Conflicting bundled digests: ' + legacy.namespace)
}

const phantom = await packPhantom()
const pin = recipe.extensions.find(p => p.namespace === 'expedition-phantom')
if (process.argv.includes('--update-phantom')) {
  pin.integrity = digest(phantom)
  await save(recipePath, JSON.stringify(recipe, null, 2) + '\n')
}
if (digest(phantom) !== pin.integrity)
  throw Error('Phantom sources changed. Review them and run prepare-shipped.mjs --update-phantom')
await save(new URL('expedition-phantom.tgz', root), phantom)
const base = JSON.parse(await readFile(new URL('../../../packs/base/package.json', import.meta.url), 'utf8'))
async function checkCompatibility(pin, bytes, baseVersion = base.version) {
  const files = await unpackTar(gunzipSync(bytes), { strict: true })
  const entry = files.find(file => file.header.name === 'package/package.json')
  if (!entry?.data) throw Error('Missing bundled manifest: ' + pin.name)
  const manifest = JSON.parse(new TextDecoder().decode(entry.data))
  if (manifest.name !== pin.name || manifest.version !== pin.version)
    throw Error('Unexpected bundled package: ' + pin.name)
  for (const [name, version, range] of [
    ['Arcadia engine', loader.arcadiaEngineVersion, manifest.engines?.arcadia],
    [base.name, baseVersion, manifest.dependencies?.[base.name]],
  ]) {
    if (!range || !semver.satisfies(version, range))
      throw Error(`${pin.name}@${pin.version} requires ${name} ${range}, found ${version}`)
  }
}
await checkCompatibility(pin, phantom)
await Promise.all([...pins.values()].map(async item => checkCompatibility(item, await prepare(item))))

// A recipe may adopt a new community release while expedition and other recipes retain older bytes.
const approvals = []
const additional = {}
for (const legacy of lock.packages) {
  if (pins.get(legacy.namespace).integrity === legacy.integrity) continue
  const bytes = await prepare(legacy, '-' + legacy.version)
  await checkCompatibility(legacy, bytes)
  additional[legacy.integrity] = Buffer.from(bytes).toString('base64')
}
for (const name of ['default', 'training-120', 'random-battle']) {
  const file = new URL('../../../packs/environment-' + name + '/package.json', import.meta.url)
  const manifest = await readFile(file, 'utf8').then(JSON.parse, error => {
    if (error.code === 'ENOENT' && name === 'random-battle') return
    throw error
  })
  if (!manifest?.arcadiaApproval) continue
  const { arcadiaApproval: approval, arcadiaBaseVersion: version, arcadiaShippedDependencies: dependencies } = manifest
  const canonical = value =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map(key => [key, canonical(value[key])]),
          )
        : value
  const recipe = { ...manifest.arcadiaEnvironment, packages: { ...manifest.dependencies, ...dependencies } }
  if (
    createHash('sha256')
      .update(JSON.stringify(canonical(recipe)))
      .digest('hex') !== approval.digest ||
    approval.packages.length !== Object.keys(dependencies).length ||
    new Set(approval.packages.map(p => p.name)).size !== approval.packages.length
  )
    throw Error('Review the official recipe: ' + name)
  for (const pin of approval.packages) {
    if (dependencies[pin.name] !== pin.version) throw Error('Incorrect official pin: ' + pin.name)
    const existing = pins.get(pin.namespace)
    const bundled = existing?.integrity === pin.integrity
    const bytes = await prepare(pin, bundled ? '' : '-' + pin.version)
    await checkCompatibility(pin, bytes, version)
    if (!bundled) additional[pin.integrity] = Buffer.from(bytes).toString('base64')
  }
  approvals.push(approval)
}
await save(new URL('approved.json', root), JSON.stringify({ approvals, additional }))
