import semver from 'semver'
import host from '../../package.json' with { type: 'json' }
import { fail, parseJsonBytes, WorkshopError } from './encoding'
import { INDEX_MAX_BYTES, parseIndex, revocationFor, type WorkshopIndex, type WorkshopProject } from './metadata'
import { matchesWorkshopSource } from './specs'

/** Returns the body, or `null` when the server reports that the file does not exist. */
export type WorkshopFetch = (url: string, maxBytes: number, signal: AbortSignal) => Promise<Uint8Array | null>

/** Last index read from a registry, kept for offline browsing. */
export interface WorkshopCache {
  index: WorkshopIndex
  site: string
  checkedAt: string
}
export interface WorkshopCacheStore {
  read(registry: string): Promise<WorkshopCache | undefined>
  write(registry: string, value: WorkshopCache): Promise<void>
}

export interface WorkshopView {
  registry: string
  index: WorkshopIndex
  /** `stale` views come from the offline cache and may miss recent revocations, so they never authorize installs. */
  freshness: 'fresh' | 'stale'
  checkedAt?: string
  error?: { code: string; message: string }
}

export interface WorkshopClientOptions {
  /** Index locations tried in order; each serves `index.json` for the same registry. */
  sites: string[]
  /** Registry ID the index must declare; defaults to the first index read. */
  registry?: string
  store: WorkshopCacheStore
  fetch?: WorkshopFetch
  now?: () => number
  timeoutMs?: number
}

export async function defaultWorkshopFetch(url: string, maxBytes: number, signal: AbortSignal) {
  const parsed = new URL(url)
  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname))
  )
    fail('WORKSHOP_URL_INVALID')
  const response = await fetch(parsed, { redirect: 'error', signal, cache: 'no-store', credentials: 'omit' })
  if (response.status === 404 || response.status === 403) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    fail('WORKSHOP_FETCH_FAILED', `HTTP ${response.status}`)
  }
  // A content-encoded response can have a larger wire size than its decoded body.
  const encoding = response.headers.get('content-encoding')
  if ((!encoding || encoding === 'identity') && Number(response.headers.get('content-length') ?? 0) > maxBytes) {
    await response.body.cancel()
    fail('WORKSHOP_LIMIT')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      fail('WORKSHOP_LIMIT')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

const errorInfo = (error: unknown) =>
  error instanceof WorkshopError
    ? { code: error.code, message: error.message }
    : { code: 'WORKSHOP_FETCH_FAILED', message: error instanceof Error ? error.message : 'Fetch failed' }

export function workshopSite(value: string) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.search || url.hash || url.username || url.password)
    fail('WORKSHOP_URL_INVALID')
  return url.href.endsWith('/') ? url.href : url.href + '/'
}

/** Read one registry's index.json from a site. */
export async function fetchWorkshopIndex(
  site: string,
  fetch: WorkshopFetch = defaultWorkshopFetch,
  signal?: AbortSignal,
) {
  const base = workshopSite(site)
  const bytes = await fetch(base + 'index.json', INDEX_MAX_BYTES, signal ?? AbortSignal.timeout(30_000))
  if (!bytes) fail('WORKSHOP_INDEX_MISSING')
  return parseIndex(parseJsonBytes(bytes, INDEX_MAX_BYTES))
}

export class WorkshopClient {
  readonly #options: WorkshopClientOptions
  readonly #fetch: WorkshopFetch
  readonly #sites: string[]
  #refreshing?: Promise<WorkshopView>

  constructor(options: WorkshopClientOptions) {
    this.#options = options
    this.#fetch = options.fetch ?? defaultWorkshopFetch
    this.#sites = [...new Set(options.sites.map(workshopSite))]
    if (!this.#sites.length) fail('WORKSHOP_URL_INVALID')
  }

  get registry() {
    return this.#options.registry
  }

  /** Latest index; falls back to the cached copy (marked stale) when every site fails. */
  refresh(signal?: AbortSignal): Promise<WorkshopView> {
    this.#refreshing ??= this.#refresh(signal).finally(() => (this.#refreshing = undefined))
    return this.#refreshing
  }

  async cached(): Promise<WorkshopView | undefined> {
    if (!this.#options.registry) return undefined
    const cache = await this.#options.store.read(this.#options.registry)
    if (!cache) return undefined
    const index = parseIndex(cache.index)
    if (index.registry !== this.#options.registry) return undefined
    return { registry: index.registry, index, freshness: 'stale', checkedAt: cache.checkedAt }
  }

  async #refresh(outer?: AbortSignal): Promise<WorkshopView> {
    const signal = AbortSignal.any([AbortSignal.timeout(this.#options.timeoutMs ?? 30_000), ...(outer ? [outer] : [])])
    const errors: string[] = []
    for (const site of this.#sites) {
      signal.throwIfAborted()
      try {
        const index = await fetchWorkshopIndex(site, this.#fetch, signal)
        if (this.#options.registry && index.registry !== this.#options.registry) fail('WORKSHOP_REGISTRY_MISMATCH')
        const checkedAt = new Date((this.#options.now ?? Date.now)()).toISOString()
        await this.#options.store.write(index.registry, { index, site, checkedAt })
        return { registry: index.registry, index, freshness: 'fresh', checkedAt }
      } catch (error) {
        if (signal.aborted && outer?.aborted) throw error
        errors.push(`${new URL(site).host}: ${errorInfo(error).code}`)
      }
    }
    const failure = new WorkshopError('WORKSHOP_SITES_FAILED', errors.join('; '))
    const cached = await this.cached().catch(() => undefined)
    if (cached) return { ...cached, error: errorInfo(failure) }
    throw failure
  }
}

export interface WorkshopGraphPackage {
  name: string
  version: string
  /** Lockfile `resolved`: a Git URL with the locked commit, or an archive URL. */
  resolved?: string
}

export interface WorkshopGraphOptions {
  npmRegistry?: string
  /** Packages the host stages from its own trusted copy, such as the shipped official base. */
  hostProvided?: (item: WorkshopGraphPackage) => boolean
}

/** An exact version selected for installation: the project must be listed and the version not revoked. */
export function resolveWorkshopTarget(view: WorkshopView, name: string, version: string) {
  if (view.freshness !== 'fresh') fail('WORKSHOP_INDEX_STALE', 'Refresh the workshop index before installing')
  const project = view.index.projects.find(item => item.name === name)
  if (!project) fail('WORKSHOP_PROJECT_UNKNOWN')
  if (!semver.valid(version)) fail('WORKSHOP_VERSION_INVALID')
  const revoked = revocationFor(view.index, name, version)
  if (revoked) fail('WORKSHOP_RELEASE_REVOKED', revoked.reason)
  return { registry: view.registry, project, version }
}
export type WorkshopInstallTarget = ReturnType<typeof resolveWorkshopTarget>

/** Reject a dependency graph containing any version this registry revokes. */
export function assertGraphNotRevoked(view: WorkshopView, graph: readonly WorkshopGraphPackage[]) {
  for (const item of graph) {
    const revoked = revocationFor(view.index, item.name, item.version)
    if (revoked) fail('WORKSHOP_RELEASE_REVOKED', `${item.name}@${item.version}: ${revoked.reason}`)
  }
}

/**
 * Check an installed or locked graph for an explicit install: the root is the selected version, fetched from the
 * project's declared source, and no package is revoked. Every listed project in the graph must also come from its
 * declared source, so a same-named package from elsewhere cannot stand in for it.
 */
export function verifyWorkshopGraph(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  graph: readonly WorkshopGraphPackage[],
  options: WorkshopGraphOptions = {},
) {
  if (view.freshness !== 'fresh') fail('WORKSHOP_INDEX_STALE', 'Refresh the workshop index before installing')
  const root = graph.find(item => item.name === target.project.name)
  if (
    !root ||
    root.version !== target.version ||
    (!options.hostProvided?.(root) &&
      !matchesWorkshopSource(target.project, root.resolved, { ...options, version: root.version }))
  )
    fail('WORKSHOP_SOURCE_MISMATCH', `${target.project.name}@${target.version}`)
  verifyWorkshopDependencies(view, graph, options)
}

export function verifyWorkshopDependencies(
  view: WorkshopView,
  graph: readonly WorkshopGraphPackage[],
  options: WorkshopGraphOptions = {},
) {
  assertGraphNotRevoked(view, graph)
  for (const item of graph) {
    if (options.hostProvided?.(item)) continue
    const project = view.index.projects.find(entry => entry.name === item.name)
    if (project && !matchesWorkshopSource(project, item.resolved, { ...options, version: item.version }))
      fail('WORKSHOP_SOURCE_MISMATCH', `${item.name}@${item.version}`)
  }
}

/** A published version and, for Git sources, the commit its tag points to. */
export interface WorkshopVersion {
  updateEligible?: false
  version: string
  commit?: string
}
export type WorkshopVersionLister = (project: WorkshopProject, signal: AbortSignal) => Promise<WorkshopVersion[]>

const byVersion = (a: WorkshopVersion, b: WorkshopVersion) => semver.rcompare(a.version, b.version)
const escapedName = (name: string) => (name.startsWith('@') ? '@' + encodeURIComponent(name.slice(1)) : name)

/** Versions of npm sources from an npm registry's abbreviated metadata. Browsers can use the public registry. */
export function npmVersionLister(
  registry = 'https://registry.npmjs.org/',
  fetch: WorkshopFetch = defaultWorkshopFetch,
): WorkshopVersionLister {
  const base = workshopSite(registry)
  return async (project, signal) => {
    if (project.source.type !== 'npm') fail('WORKSHOP_SOURCE_UNSUPPORTED')
    const bytes = await fetch(base + escapedName(project.name), 32 * 1024 * 1024, signal)
    if (!bytes) return []
    const value = parseJsonBytes(bytes, 32 * 1024 * 1024) as {
      versions?: Record<string, { engines?: { arcadia?: string }; deprecated?: string }>
      'dist-tags'?: { latest?: string }
    }
    return Object.keys(value?.versions ?? {})
      .filter(version => semver.valid(version))
      .map(version => {
        const pkg = value.versions?.[version]
        const range = pkg?.engines?.arcadia
        const latest = value['dist-tags']?.latest
        const eligible =
          !pkg?.deprecated &&
          (!range || semver.satisfies(host.arcadiaEngineVersion, range)) &&
          (!latest || (semver.valid(latest) && semver.lte(version, latest))) &&
          (project.name !== '@arcadia-eternity/data-pack-base' || !!range)
        return eligible ? { version } : { version, updateEligible: false as const }
      })
      .sort(byVersion)
  }
}

/**
 * Tag versions of GitHub repositories through jsDelivr, which serves CORS-enabled metadata for browsers.
 * Hosts with Git use `git ls-remote` instead, which supports any repository and returns commits.
 */
export function jsdelivrGitVersionLister(fetch: WorkshopFetch = defaultWorkshopFetch): WorkshopVersionLister {
  return async (project, signal) => {
    if (project.source.type !== 'git') fail('WORKSHOP_SOURCE_UNSUPPORTED')
    const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(project.source.url)
    if (!match) fail('WORKSHOP_SOURCE_UNSUPPORTED', 'Only github.com versions can be listed in the browser')
    const bytes = await fetch('https://data.jsdelivr.com/v1/packages/gh/' + match[1], 4 * 1024 * 1024, signal)
    if (!bytes) return []
    const value = parseJsonBytes(bytes, 4 * 1024 * 1024) as { versions?: { version?: unknown }[] }
    return (value?.versions ?? [])
      .map(item => item?.version)
      .filter((version): version is string => typeof version === 'string' && semver.valid(version) === version)
      .map(version => ({ version }))
      .sort(byVersion)
  }
}

/** Dispatch by source type. */
export function workshopVersionLister(listers: {
  git: WorkshopVersionLister
  npm: WorkshopVersionLister
}): WorkshopVersionLister {
  return (project, signal) => listers[project.source.type](project, signal)
}

/** Versions that are not revoked, newest first. */
export function availableVersions(index: WorkshopIndex, project: WorkshopProject, versions: WorkshopVersion[]) {
  return versions.filter(item => !revocationFor(index, project.name, item.version))
}
