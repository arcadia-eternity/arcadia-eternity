import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

export const digest = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64')

// Keep existing Expedition save IDs even though the public package has a different name.
export function releaseRepository(pin) {
  return pin.namespace === 'expedition-phantom' ? 'arcadia-eternity/shadow-phantom-community-pack' : undefined
}

export function validateSource(pin) {
  const { namespace, name, version, resolved } = pin
  const repo = releaseRepository(pin)
  const slug = repo ? 'shadow-phantom-community' : namespace
  const expected = repo
    ? `https://github.com/${repo}/releases/download/v${version}/arcadia-eternity-${slug}-${version}.tgz`
    : `https://registry.npmjs.org/${name}/-/${slug}-${version}.tgz`
  if (
    !/^[a-z0-9-]+-community$/.test(slug) ||
    name !== '@arcadia-eternity/' + slug ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    resolved !== expected
  )
    throw Error('Unexpected bundled package source: ' + name)
}

export async function downloadArchive(pin) {
  validateSource(pin)
  const signal = AbortSignal.timeout(45000)
  const github = releaseRepository(pin)
  let response = await fetch(pin.resolved, { signal, redirect: github ? 'manual' : 'error' })
  if (github && response.status === 302) {
    const url = new URL(response.headers.get('location'))
    if (url.origin !== 'https://release-assets.githubusercontent.com') throw Error('Unexpected release asset host')
    response = await fetch(url, { signal, redirect: 'error' })
  }
  if (!response.ok) throw Error('HTTP ' + response.status)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (digest(bytes) !== pin.integrity) throw Error('SHA-512 mismatch')
  return bytes
}

export async function readManifest(pin, bytes) {
  const { unpackTar } = await import('modern-tar')
  const files = await unpackTar(gunzipSync(bytes), { strict: true })
  const entry = files.find(file => file.header.name === 'package/package.json')
  if (!entry?.data) throw Error('Missing bundled manifest: ' + pin.name)
  const manifest = JSON.parse(new TextDecoder().decode(entry.data))
  if (manifest.name !== pin.name || manifest.version !== pin.version || manifest.arcadia?.namespace !== pin.namespace)
    throw Error('Unexpected bundled package: ' + pin.name)
  return manifest
}
