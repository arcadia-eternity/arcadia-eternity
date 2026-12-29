import { sha256Bytes } from '@arcadia-eternity/const'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { candidateSpec } from './dependency-specs.ts'
import { isRecord } from './types.ts'
export { EnvironmentDocumentV2Schema } from './debug-environments.ts'

export const materialRoots = new Set(['package.json', 'package-lock.json', 'node_modules', 'candidates', 'skins'])
export const forbiddenMaterialNames = new Set(['.git', '.env', '.npmrc', '.arcadia', '.bin'])

/** Bound the decoded size before allocating bytes. Avoid a repeated regexp group per Base64 quartet. */
export function materialDataByteLength(data: string, remainingBytes: number): number | 'limit' | 'invalid' {
  if (data.length % 4 !== 0) return 'invalid'
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  const size = (data.length / 4) * 3 - padding
  if (size > remainingBytes) return 'limit'
  const end = data.length - padding
  if (/[^A-Za-z0-9+/]/.test(data.slice(0, end))) return 'invalid'
  // Canonical encoders leave the unused bits of the last sextet clear.
  if (padding) {
    const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(data[end - 1])
    if (last & (padding === 2 ? 15 : 3)) return 'invalid'
  }
  return size
}

export function validMaterialPath(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0')) return false
  const parts = value.split('/')
  return (
    materialRoots.has(parts[0]) &&
    !(parts[0] === 'skins' && parts.length > 1 && !/^skins\/\d+(?:\/skins\.json|\/assets(?:\/.+)?)?$/.test(value)) &&
    !parts.some(
      part =>
        !part ||
        part === '.' ||
        part === '..' ||
        forbiddenMaterialNames.has(part) ||
        /[<>:"|?*]/.test(part) ||
        [...part].some(character => (character.codePointAt(0) ?? 0) < 32) ||
        /[. ]$/.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  )
}

export type ArchiveReference = {
  location: string
  paths: string[]
  digest: string
  bundledBase?: true
  external?: { name: string; version: string; integrity: string; manual: boolean }
}
export const publicTarball =
  /^https:\/\/registry\.npmjs\.org\/(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*\/-\/[a-zA-Z0-9_.+-]+\.tgz$/
const locationPattern =
  /^(?:node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*\/)*node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/

export function sourceFor(lock: unknown, location: string) {
  if (!locationPattern.test(location) || !isRecord(lock) || !isRecord(lock.packages)) return
  const pkg = lock.packages[location]
  if (
    !isRecord(pkg) ||
    typeof pkg.version !== 'string' ||
    typeof pkg.resolved !== 'string' ||
    typeof pkg.integrity !== 'string' ||
    !/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(pkg.integrity)
  )
    return
  if (candidateSpec.test(pkg.resolved) || /^https:\/\//.test(pkg.resolved))
    return { resolved: pkg.resolved, integrity: pkg.integrity, version: pkg.version }
}

export function hasArchiveCredentials(source: string) {
  const url = new URL(source)
  return !!(
    url.username ||
    url.password ||
    [...url.searchParams.keys()].some(key => /token|secret|password|credential|authorization/i.test(key))
  )
}

export function packageLocation(path: string) {
  const start = path.lastIndexOf('node_modules/')
  if (start < 0 || (start && path[start - 1] !== '/')) return ''
  const parts = path.slice(start + 13).split('/')
  return path.slice(0, start + 13) + parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join('/')
}

export function fileDigest(files: { path: string; bytes: Uint8Array }[]) {
  const digest = sha256.create()
  const encoder = new TextEncoder()
  for (const file of files) digest.update(encoder.encode(file.path + '\0')).update(sha256Bytes(file.bytes))
  return bytesToHex(digest.digest())
}

export function externalDependency(source: NonNullable<ReturnType<typeof sourceFor>>, location: string) {
  if (!source.resolved.startsWith('https:')) return
  return {
    name: location.slice(location.lastIndexOf('node_modules/') + 13),
    version: source.version,
    integrity: source.integrity,
    manual: !publicTarball.test(source.resolved),
  }
}
