import { isDependencySpec, parseLockedGit, satisfiesSpec } from '@arcadia-eternity/pack-loader/workshop'

export { isDependencySpec, satisfiesSpec }

/** Host-local archive captured into a project or environment. */
export const candidateSpec = /^file:candidates\/[a-zA-Z0-9_.-]+\.tgz$/

/** A declaration hosts install: a shareable npm declaration, or a captured local archive when allowed. */
export const isInstallSpec = (spec: unknown, candidates = true): spec is string =>
  isDependencySpec(spec) || (candidates && typeof spec === 'string' && candidateSpec.test(spec))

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
