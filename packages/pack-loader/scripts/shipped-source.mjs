import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

export const digest = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64')

export function validateSource(pin) {
  const { namespace, name, version, resolved } = pin
  // Existing Expedition saves address this package by its original namespace.
  const slug = namespace === 'expedition-phantom' ? 'shadow-phantom-community' : namespace
  const expected = `https://registry.npmjs.org/${name}/-/${slug}-${version}.tgz`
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
  const response = await fetch(pin.resolved, { signal: AbortSignal.timeout(45000), redirect: 'error' })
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
