import {
  isDependencySpec,
  matchesWorkshopSource,
  parseDependencySpec,
  parseLockedGit,
  satisfiesSpec,
} from '@arcadia-eternity/pack-loader/workshop'
import { isRecord } from './types.ts'

export { isDependencySpec, satisfiesSpec }

/** Host-local archive captured into a project or environment. */
export const candidateSpec = /^file:candidates\/[a-zA-Z0-9_.-]+\.tgz$/

/** A declaration hosts install: a shareable npm declaration, or a captured local archive when allowed. */
export const isInstallSpec = (spec: unknown, candidates = true): spec is string =>
  isDependencySpec(spec) || (candidates && typeof spec === 'string' && candidateSpec.test(spec))

export const isCustomRegistry = (registry: string) => new URL(registry).origin !== 'https://registry.npmjs.org'

function hasRegistryIntegrity(integrity: unknown) {
  if (typeof integrity !== 'string') return false
  const match = /^(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(integrity)
  if (!match) return false
  const digest = Buffer.from(match[2], 'base64')
  const size = match[1] === 'sha1' ? 20 : Number(match[1].slice(3)) / 8
  return digest.length === size && digest.toString('base64') === match[2]
}

export function matchesDirectPin(name: string, spec: string, pin: unknown, npmRegistry: string, previous?: string) {
  if (!isRecord(pin) || typeof pin.version !== 'string' || typeof pin.resolved !== 'string') return false
  if (candidateSpec.test(spec)) return pin.resolved === spec
  if (!satisfiesSpec(pin.version, spec, pin.resolved)) return false
  if (parseDependencySpec(spec)?.type !== 'range') return true
  const old = parseDependencySpec(previous)
  if (old && old.type !== 'range') return false
  return (
    matchesWorkshopSource({ name, source: { type: 'npm' } }, pin.resolved, { version: pin.version, npmRegistry }) &&
    (!isCustomRegistry(npmRegistry) || hasRegistryIntegrity(pin.integrity))
  )
}

/**
 * A lockfile source that pins exact bytes or an exact commit: an HTTPS archive with its integrity, a Git URL with a
 * full commit, or a captured candidate archive. Branches and unpinned URLs never enter a lock.
 */
export function isPinnedSource(entry: { resolved?: unknown; integrity?: unknown }, candidates = false) {
  const { resolved } = entry
  if (typeof resolved !== 'string') return false
  if (candidates && candidateSpec.test(resolved)) return true
  if (parseLockedGit(resolved)) return true
  const url = URL.parse(resolved)
  return !!url && url.protocol === 'https:' && !url.username && !url.password && typeof entry.integrity === 'string'
}
