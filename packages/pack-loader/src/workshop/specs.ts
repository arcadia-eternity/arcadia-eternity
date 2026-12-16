import semver from 'semver'
import { fail } from './encoding'
import { isExactVersion, isNpmName, parseGitRepository, type WorkshopProject } from './metadata'

/**
 * Dependency declarations follow npm's own syntax. Ranges resolve against an npm registry; Git URLs must carry
 * `#semver:<range>` or a full commit so npm locks a commit rather than a moving branch; tarball URLs are HTTPS
 * archives such as GitHub Release assets.
 */
export type DependencySpec =
  | { type: 'range'; range: string }
  | { type: 'git'; repository: string; range?: string; commit?: string }
  | { type: 'tarball'; url: string }

const hostedShortcuts: Record<string, string> = {
  github: 'https://github.com/',
  gitlab: 'https://gitlab.com/',
  bitbucket: 'https://bitbucket.org/',
}
const commitPattern = /^[0-9a-f]{40}$/

function gitFragment(fragment: string, repository: string): DependencySpec | undefined {
  if (fragment.startsWith('semver:')) {
    const range = fragment.slice(7)
    return semver.validRange(range) ? { type: 'git', repository, range } : undefined
  }
  return commitPattern.test(fragment) ? { type: 'git', repository, commit: fragment } : undefined
}

/** A shareable dependency declaration, or `undefined` for local paths, branches, credentials and other forms. */
export function parseDependencySpec(spec: unknown): DependencySpec | undefined {
  if (typeof spec !== 'string' || !spec.trim() || spec.length > 1024) return undefined
  // Ranges such as `>=1.5 <2` contain spaces; URLs and shortcuts never do.
  if (!/[/:\\]/.test(spec) && semver.validRange(spec)) return { type: 'range', range: spec }
  if (/\s/.test(spec)) return undefined
  const shortcut = /^(github|gitlab|bitbucket):([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)#(.+)$/.exec(spec)
  if (shortcut) {
    const repository = parseGitRepository(hostedShortcuts[shortcut[1]] + shortcut[2], 'dependency')
    return gitFragment(shortcut[3], repository)
  }
  if (spec.startsWith('git+https://')) {
    const hash = spec.indexOf('#')
    if (hash < 0) return undefined
    try {
      return gitFragment(spec.slice(hash + 1), parseGitRepository(spec.slice(4, hash), 'dependency'))
    } catch {
      return undefined
    }
  }
  if (spec.startsWith('https://')) {
    const url = URL.parse(spec)
    if (!url || url.username || url.password || url.hash || !url.pathname.endsWith('.tgz')) return undefined
    return { type: 'tarball', url: url.href }
  }
  return undefined
}

export const isDependencySpec = (spec: unknown): spec is string => parseDependencySpec(spec) !== undefined

export function dependencyUpdateRange(spec: string) {
  const parsed = parseDependencySpec(spec)
  const range = parsed && parsed.type !== 'tarball' ? parsed.range : undefined
  return range && !semver.valid(semver.validRange(range)) ? range : undefined
}

export function dependencySource(spec: string) {
  const parsed = parseDependencySpec(spec)
  if (parsed?.type === 'range') return 'npm'
  if (parsed?.type === 'git') return parsed.repository
}

export interface DependencySelection {
  versions: Record<string, string>
  sourceChanges?: Record<string, string>
}

export function planDependencyUpdates(declarations: Record<string, string>, selection: DependencySelection) {
  const { versions, sourceChanges = {} } = selection
  const packages = { ...declarations }
  if (!sourceChanges || typeof sourceChanges !== 'object' || Array.isArray(sourceChanges))
    fail('INSTALL_VERSION_INVALID')
  for (const [name, source] of Object.entries(sourceChanges)) {
    const range = dependencyUpdateRange(declarations[name])
    if (!range || !versions || !Object.hasOwn(versions, name) || source === dependencySource(declarations[name]))
      fail('INSTALL_VERSION_INVALID', name)
    const spec = source === 'npm' ? range : `git+${parseGitRepository(source)}.git#semver:${range}`
    if (dependencySource(spec) !== source || dependencyUpdateRange(spec) !== range)
      fail('INSTALL_VERSION_INVALID', name)
    packages[name] = spec
  }
  return { packages, pins: pinDependencyUpdates(packages, versions) }
}

export function pinDependencyUpdates(declarations: Record<string, string>, versions: Record<string, string>) {
  const result = { ...declarations }
  if (!versions || typeof versions !== 'object' || Array.isArray(versions) || !Object.keys(versions).length)
    fail('INSTALL_VERSION_INVALID')
  for (const [name, version] of Object.entries(versions)) {
    const spec = declarations[name]
    const range = Object.hasOwn(declarations, name) && dependencyUpdateRange(spec)
    if (!range || !isExactVersion(version) || !semver.satisfies(version, range)) fail('INSTALL_VERSION_INVALID', name)
    result[name] = spec === range ? version : spec.slice(0, -range.length) + version
  }
  return result
}

export function eligibleUpdate(
  versions: readonly { version: string; updateEligible?: false }[],
  current: string,
  range?: string,
  revoked: (version: string) => boolean = () => false,
  allowSameVersion = false,
) {
  return versions.find(
    ({ version, updateEligible }) =>
      updateEligible !== false &&
      semver.valid(version) &&
      !revoked(version) &&
      (!current ||
        (semver.valid(current) && (semver.gt(version, current) || (allowSameVersion && version === current)))) &&
      (!semver.prerelease(version) || (current && semver.prerelease(current))) &&
      (!range || semver.satisfies(version, range)),
  )?.version
}

/** Leaf changes keep review useful even for a large nested rules document. */
export function ruleChanges(before: unknown, after: unknown) {
  const changes: { name: string; before?: string; after?: string }[] = []
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value)
  function compare(left: unknown, right: unknown, path: string) {
    if (left === right) return
    if ((record(left) || left === undefined) && (record(right) || right === undefined)) {
      for (const key of new Set([...Object.keys(left ?? {}), ...Object.keys(right ?? {})]))
        compare(left?.[key], right?.[key], path ? `${path}.${key}` : key)
      return
    }
    const a = JSON.stringify(left),
      b = JSON.stringify(right)
    if (a !== b) changes.push({ name: path, before: a, after: b })
  }
  compare(before, after, '')
  return changes
}

/** The commit npm locked for a Git dependency, from a lockfile `resolved` value such as `git+ssh://git@host/a/b.git#sha`. */
export function parseLockedGit(resolved: unknown): { repository: string; commit: string } | undefined {
  if (typeof resolved !== 'string') return undefined
  const match = /^git\+(?:https:\/\/|ssh:\/\/git@)([^/#@]+)\/([^#]+)#([0-9a-f]{40})$/.exec(resolved)
  if (!match) return undefined
  try {
    return { repository: parseGitRepository(`https://${match[1]}/${match[2]}`, 'resolved'), commit: match[3] }
  } catch {
    return undefined
  }
}

/** Whether an installed package satisfies its declaration; Git versions come from the tag npm selected. */
export function satisfiesSpec(version: string, spec: string, resolved?: string) {
  const parsed = parseDependencySpec(spec)
  if (!parsed) return false
  if (parsed.type === 'range') return semver.satisfies(version, parsed.range)
  if (parsed.type === 'tarball') return resolved === undefined || resolved === parsed.url
  const locked = parseLockedGit(resolved)
  if (!locked || locked.repository !== parsed.repository) return false
  return parsed.commit ? locked.commit === parsed.commit : semver.satisfies(version, parsed.range!)
}

/**
 * One exact version of a package: `name@1.2.3` from the registry, or `name@git+https://host/a/b.git#semver:1.2.3`
 * from a Git release tag. `source` is the declaration after the name when it is not a plain version.
 */
export function parseExactPackageSpec(value: unknown): { name: string; version: string; source?: string } | undefined {
  if (typeof value !== 'string' || value.length > 1024) return undefined
  const at = value.indexOf('@', 1)
  if (at < 0) return undefined
  const name = value.slice(0, at)
  const rest = value.slice(at + 1)
  if (!isNpmName(name)) return undefined
  if (isExactVersion(rest)) return { name, version: rest }
  const parsed = parseDependencySpec(rest)
  if (parsed?.type === 'git' && isExactVersion(parsed.range)) return { name, version: parsed.range, source: rest }
  return undefined
}

/** A named Git commit identifies the archive exactly, but the version must come from its manifest. */
export function parseNamedGitCommitSpec(value: unknown): { name: string; source: string } | undefined {
  if (typeof value !== 'string' || value.length > 1024) return undefined
  const at = value.indexOf('@', 1)
  if (at < 0) return undefined
  const name = value.slice(0, at)
  const source = value.slice(at + 1)
  const parsed = parseDependencySpec(source)
  if (isNpmName(name) && parsed?.type === 'git' && parsed.commit) return { name, source }
  return undefined
}

/** `name@<declaration>` that installs an exact workshop version from the project's source. */
export const workshopPackageSpec = (project: Pick<WorkshopProject, 'name' | 'source'>, version: string) =>
  `${project.name}@${workshopDependencySpec(project, version)}`

/** The npm declaration that installs an exact workshop version from the project's source. */
export function workshopDependencySpec(project: Pick<WorkshopProject, 'source'>, version: string) {
  if (!semver.valid(version)) fail('WORKSHOP_VERSION_INVALID')
  return project.source.type === 'git' ? `git+${project.source.url}.git#semver:${version}` : version
}

/**
 * Whether a lockfile entry came from the project's declared source: the declared Git repository at a commit, or
 * an npm registry tarball. A package of the same name from anywhere else is not this project.
 */
export function matchesWorkshopSource(
  project: Pick<WorkshopProject, 'name' | 'source'>,
  resolved: unknown,
  { version, npmRegistry = 'https://registry.npmjs.org/' }: { version?: string; npmRegistry?: string } = {},
) {
  if (project.source.type === 'git') return parseLockedGit(resolved)?.repository === project.source.url
  if (typeof resolved !== 'string') return false
  const url = URL.parse(resolved)
  // Published npm locks keep the canonical tarball even when the installer downloads via npmmirror.
  const registry = URL.parse(
    npmRegistry === 'https://registry.npmmirror.com/' && url?.origin === 'https://registry.npmjs.org'
      ? url.origin
      : npmRegistry,
  )
  const safe = (value: URL | null): value is URL =>
    !!value && ['http:', 'https:'].includes(value.protocol) && !value.username && !value.password && !value.hash
  if (!safe(url) || !safe(registry) || registry.search || url.origin !== registry.origin) return false
  const rawPath = /^https?:\/\/[^/\\?#]+(\/[^\\?#]*)(?:\?[^#]*)?$/i.exec(resolved)?.[1]
  if (rawPath !== url.pathname) return false
  const base = registry.pathname.replace(/\/+$/, '') + '/'
  if (!rawPath.startsWith(base)) return false
  // Managed installs verify custom HTTPS registry URLs against the exact package metadata.
  if (registry.protocol === 'https:' && registry.origin !== 'https://registry.npmjs.org')
    return rawPath.endsWith('.tgz') && !/%2f|%5c|%25/i.test(rawPath)
  if (resolved.includes('?')) return false
  const parts = rawPath.slice(base.length).split('/-/')
  if (parts.length !== 2) return false
  const [name, filename] = parts
  const scoped = project.name.startsWith('@') && name.replace(/%2f/i, '/') === project.name
  if (name !== project.name && !scoped) return false
  const prefix = `${project.name.split('/').at(-1)}-`
  if (!filename.startsWith(prefix) || !filename.endsWith('.tgz')) return false
  const actualVersion = filename.slice(prefix.length, -4)
  return isExactVersion(actualVersion) && (version === undefined || actualVersion === version)
}
