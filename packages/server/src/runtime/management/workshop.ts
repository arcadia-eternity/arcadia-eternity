import { randomUUID } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { acquireAuthorEnvironment } from '@arcadia-eternity/content-sdk/management-workspace'
import {
  fileWorkshopCacheStore,
  gitVersionLister,
  inspectNpmProject,
  readWorkshopLockGraph,
} from '@arcadia-eternity/pack-loader/node'
import {
  OFFICIAL_REGISTRY,
  OFFICIAL_WORKSHOP_SITES,
  WorkshopClient,
  assertGraphNotRevoked,
  availableVersions,
  npmVersionLister,
  parseLockedGit,
  registryIdPattern,
  resolveWorkshopTarget,
  revocationFor,
  verifyWorkshopDependencies,
  verifyWorkshopGraph,
  workshopDependencySpec,
  workshopSite,
  workshopVersionLister,
  type WorkshopFetch,
  type WorkshopGraphPackage,
  type WorkshopInstallTarget,
  type WorkshopVersion,
  type WorkshopVersionLister,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import type { EnvironmentDocument } from '@arcadia-eternity/content-sdk/management-workspace'
import { assertPublicHost, publicWorkshopFetch } from './workshop-fetch'

/**
 * `required`: every install needs a fresh index. `available`: use a fresh index, else the offline cache; with
 * neither, installs proceed unchecked. `off`: no checks. Explicit workshop installs always need a fresh index of
 * the registry they install from.
 */
export type WorkshopCheckMode = 'required' | 'available' | 'off'

export interface WorkshopGraphCheck {
  /** Rejects an installed project whose graph contains a revoked version. */
  check(directory: string, signal?: AbortSignal): Promise<void>
}

/** An exact version of a listed project selected through the management API. */
export interface WorkshopTarget {
  registry: string
  name: string
  version: string
  expectedSource?: string
}

export interface WorkshopRecipe {
  document: EnvironmentDocument
  directory: string
}

/** A third-party index the host operator added. */
export interface HostRegistry {
  id: string
  site: string
}

const BASE_PACKAGE = '@arcadia-eternity/data-pack-base'
/** The host always stages the official base from its own shipped or cached copy. */
const hostProvided = (item: { name: string }) => item.name === BASE_PACKAGE
const failure = (code: string, status = 422, message?: string): never => {
  throw Object.assign(new Error(message ?? code), { code, status })
}

/**
 * An explicit install may only bring in projects some index lists; the per-index checks have already matched each
 * listed package to its declared source. Host-provided packages are staged from the host's own copy.
 */
function requireListed(views: readonly WorkshopView[], graph: readonly WorkshopGraphPackage[]) {
  const unlisted = graph.filter(
    item => !hostProvided(item) && !views.some(view => view.index.projects.some(project => project.name === item.name)),
  )
  if (unlisted.length)
    failure(
      'WORKSHOP_DEPENDENCY_UNLISTED',
      422,
      unlisted
        .slice(0, 10)
        .map(item => `${item.name}@${item.version}`)
        .join(', '),
    )
}

/** Official-index revocation checks only; `off` disables them. */
export function createWorkshopGraphCheck(options: {
  mode: WorkshopCheckMode
  directory: string
  offline?: boolean
  officialSites?: string[]
  fetch?: WorkshopFetch
  now?: () => number
  onUnavailable?: (error: unknown) => void
}): ServerWorkshop | undefined {
  if (options.mode === 'off') return undefined
  const { onUnavailable, ...rest } = options
  return new ServerWorkshop({ ...rest, ...(onUnavailable && { onUnavailable: (_, error) => onUnavailable(error) }) })
}

/** Host configuration of third-party indexes: `[{ "id": "community", "site": "https://example.org/workshop/" }]`. */
export function parseHostRegistries(value: unknown): HostRegistry[] {
  const list = Array.isArray(value) ? value : (value as { registries?: unknown } | null)?.registries
  if (!Array.isArray(list) || list.length > 32) throw new Error('WORKSHOP_REGISTRIES_INVALID')
  const ids = new Set<string>([OFFICIAL_REGISTRY])
  return list.map(item => {
    const { id, site, ...rest } = (item ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || !registryIdPattern.test(id) || typeof site !== 'string' || Object.keys(rest).length)
      throw new Error('WORKSHOP_REGISTRIES_INVALID')
    if (ids.has(id)) throw new Error('WORKSHOP_REGISTRY_EXISTS')
    ids.add(id)
    return { id, site: workshopSite(site) }
  })
}

/**
 * Workshop indexes for a standalone server: the official index plus third-party indexes from host configuration.
 * Remote callers select only registry IDs; they can never add an index.
 */
export class ServerWorkshop implements WorkshopGraphCheck {
  readonly #options: {
    mode: WorkshopCheckMode
    install: boolean
    directory: string
    offline?: boolean
    allowThirdPartyContent?: boolean
    npm?: { registry?: string; cache?: string }
    fetch?: WorkshopFetch
    acquire?: (
      target: WorkshopInstallTarget,
      destination: string,
      signal: AbortSignal,
    ) => Promise<WorkshopRecipe & { name?: string; version?: string }>
    checkHost: (host: string) => Promise<void>
    onUnavailable?: (registry: string, error: unknown) => void
  }
  readonly #clients = new Map<string, WorkshopClient>()
  readonly #sites = new Map<string, string>()
  readonly #versionListerOverride?: WorkshopVersionLister

  constructor(options: {
    mode: WorkshopCheckMode
    /** Host switch for explicit installs through management; graph checks still run when it is off. Default on. */
    install?: boolean
    /** Index cache and recipe staging. */
    directory: string
    offline?: boolean
    /** Host acquisition policy; without it only official projects of the official index can be installed. */
    allowThirdPartyContent?: boolean
    officialSites?: string[]
    /** Third-party indexes from host configuration, already checked with `parseHostRegistries`. */
    registries?: readonly HostRegistry[]
    /** Defaults to HTTPS requests that only reach public addresses. */
    fetch?: WorkshopFetch
    now?: () => number
    /** npm registry and cache used to download environment recipes. */
    npm?: { registry?: string; cache?: string }
    /** Replaces live release lookup when a host has its own version source. */
    versions?: WorkshopVersionLister
    /** Replaces the download of an environment recipe, for hosts with their own acquisition. */
    acquire?: (
      target: WorkshopInstallTarget,
      destination: string,
      signal: AbortSignal,
    ) => Promise<WorkshopRecipe & { name?: string; version?: string }>
    /** Refuses Git hosts that resolve to non-public addresses before npm contacts them. */
    checkHost?: (host: string) => Promise<void>
    onUnavailable?: (registry: string, error: unknown) => void
  }) {
    if (!isAbsolute(options.directory)) throw new Error('WORKSHOP_DIRECTORY_INVALID')
    this.#options = { ...options, install: options.install ?? true, checkHost: options.checkHost ?? assertPublicHost }
    this.#versionListerOverride = options.versions
    const store = fileWorkshopCacheStore(join(options.directory, 'index'))
    const fetch = options.fetch ?? publicWorkshopFetch
    const entries: [string, string[]][] = [
      [OFFICIAL_REGISTRY, options.officialSites ?? OFFICIAL_WORKSHOP_SITES],
      ...(options.registries ?? []).map(item => [item.id, [item.site]] as [string, string[]]),
    ]
    for (const [registry, sites] of entries) {
      if (this.#clients.has(registry)) throw new Error('WORKSHOP_REGISTRY_EXISTS')
      this.#clients.set(registry, new WorkshopClient({ sites, registry, store, fetch, now: options.now }))
      this.#sites.set(registry, workshopSite(sites[0]))
    }
  }

  get installEnabled() {
    return this.#options.install
  }

  registries() {
    return [...this.#clients.keys()].map(id => ({ id, official: id === OFFICIAL_REGISTRY, site: this.#sites.get(id)! }))
  }

  #client(registry: string) {
    const client = this.#clients.get(registry)
    if (!client) failure('WORKSHOP_REGISTRY_UNKNOWN', 404)
    return client!
  }

  async #versions(view: WorkshopView, projectName: string, signal?: AbortSignal): Promise<WorkshopVersion[]> {
    const project = view.index.projects.find(item => item.name === projectName)
    if (!project) return failure('WORKSHOP_PROJECT_UNKNOWN', 404)
    const list =
      this.#versionListerOverride ??
      workshopVersionLister({
        git: gitVersionLister(),
        npm: npmVersionLister(this.#options.npm?.registry, this.#options.fetch),
      })
    return availableVersions(view.index, project, await list(project, signal ?? AbortSignal.timeout(60_000)))
  }

  /** Cached view when one exists and `refresh` is false; otherwise the latest view. */
  async view(registry: string, refresh: boolean, signal?: AbortSignal): Promise<WorkshopView> {
    const client = this.#client(registry)
    if (this.#options.offline) return (await client.cached()) ?? failure('WORKSHOP_INDEX_UNAVAILABLE', 409)
    if (!refresh) {
      const cached = await client.cached()
      if (cached) return cached
    }
    return client.refresh(signal)
  }

  async versions(registry: string, name: string, expectedSource?: string, signal?: AbortSignal) {
    const view = await this.view(registry, true, signal)
    const project = view.index.projects.find(item => item.name === name)
    if (!project) return failure('WORKSHOP_PROJECT_UNKNOWN', 404)
    const source = project.source.type === 'git' ? project.source.url : project.source.type
    if (expectedSource !== undefined && expectedSource !== source) failure('WORKSHOP_VERSION_SOURCE_CHANGED', 409)
    return this.#versions(view, name, signal)
  }

  /** Views for the host graph check: every index, following the configured mode. */
  async #checkViews(signal?: AbortSignal) {
    const views: WorkshopView[] = []
    for (const [registry, client] of this.#clients) {
      let view: WorkshopView | undefined
      if (this.#options.offline) view = await client.cached()
      else
        try {
          view = await client.refresh(signal)
        } catch (error) {
          signal?.throwIfAborted()
          if (this.#options.mode === 'required') throw error
          this.#options.onUnavailable?.(registry, error)
        }
      if (!view) {
        if (this.#options.mode === 'required') failure('WORKSHOP_INDEX_STALE', 409)
        continue
      }
      if (view.freshness !== 'fresh' && this.#options.mode === 'required') failure('WORKSHOP_INDEX_STALE', 409)
      views.push(view)
    }
    return views
  }

  /** Any environment apply: no installed version may be revoked. Local archives and other sources stay allowed. */
  async check(directory: string, signal?: AbortSignal) {
    if (this.#options.mode === 'off') return
    const views = await this.#checkViews(signal)
    if (!views.length) return
    const inspection = await inspectNpmProject(directory)
    signal?.throwIfAborted()
    for (const view of views) assertGraphNotRevoked(view, inspection.packages)
  }

  /** A fresh, unrevoked exact version. The official base is staged by the host and is never installed this way. */
  async resolve(target: WorkshopTarget, signal?: AbortSignal) {
    if (!this.#options.install) failure('WORKSHOP_INSTALL_DISABLED', 403)
    if (this.#options.offline) failure('WORKSHOP_OFFLINE', 409)
    const view = await this.#client(target.registry).refresh(signal)
    if (view.freshness !== 'fresh') failure('WORKSHOP_INDEX_STALE', 409, view.error?.code)
    const resolved = resolveWorkshopTarget(view, target.name, target.version)
    const source = resolved.project.source.type === 'git' ? resolved.project.source.url : resolved.project.source.type
    if (target.expectedSource !== undefined && target.expectedSource !== source)
      failure('WORKSHOP_VERSION_SOURCE_CHANGED', 409)
    if (resolved.project.kind === 'environment') {
      const latest = (await this.#versions(view, target.name, signal)).find(item => item.updateEligible !== false)
      if (!latest || latest.version !== resolved.version) failure('WORKSHOP_ENVIRONMENT_LATEST_REQUIRED', 409)
    }
    if (hostProvided(resolved.project)) failure('WORKSHOP_HOST_PROVIDED', 409)
    // Official projects come only from the official index.
    const official = view.registry === OFFICIAL_REGISTRY && resolved.project.official
    if (!official && !this.#options.allowThirdPartyContent) failure('THIRD_PARTY_CONTENT_NOT_AUTHORIZED', 403)
    if (resolved.project.source.type === 'git')
      await this.#options.checkHost(new URL(resolved.project.source.url).hostname)
    return { view, target: resolved, official, spec: workshopDependencySpec(resolved.project, resolved.version) }
  }

  /** Fresh views of other indexes that are reachable now, checked alongside the target index. */
  async #others(registry: string, signal?: AbortSignal) {
    const views: WorkshopView[] = []
    for (const [id, client] of this.#clients) {
      if (id === registry) continue
      const view = await client.refresh(signal).catch(() => undefined)
      signal?.throwIfAborted()
      if (view?.freshness === 'fresh') views.push(view)
    }
    return views
  }

  /**
   * Download an environment recipe from its declared source and check its pinned lock. The caller owns the returned
   * directory and must call `release`.
   */
  async acquireEnvironment(resolved: Awaited<ReturnType<ServerWorkshop['resolve']>>, signal: AbortSignal) {
    const { view, target, spec } = resolved
    if (target.project.kind !== 'environment') failure('WORKSHOP_KIND_MISMATCH', 409)
    const staging = join(this.#options.directory, 'staging')
    await mkdir(staging, { recursive: true, mode: 0o700 })
    const directory = join(staging, 'recipe-' + randomUUID())
    const release = () => rm(directory, { recursive: true, force: true })
    try {
      const acquired = this.#options.acquire
        ? await this.#options.acquire(target, directory, signal)
        : await acquireAuthorEnvironment(
            {
              kind: 'npm',
              name: target.project.name,
              version: target.version,
              ...(spec !== target.version && { spec }),
            },
            directory,
            {
              signal,
              offline: false,
              captureSkins: false,
              cache: this.#options.npm?.cache,
              registry: this.#options.npm?.registry,
            },
          )
      signal.throwIfAborted()
      if (
        (acquired.name !== undefined && acquired.name !== target.project.name) ||
        (acquired.version !== undefined && acquired.version !== target.version)
      )
        failure('WORKSHOP_SOURCE_MISMATCH')
      const pinned = await readWorkshopLockGraph(acquired.directory)
      for (const host of new Set(pinned.flatMap(item => parseLockedGit(item.resolved)?.repository ?? [])))
        await this.#options.checkHost(new URL(host).hostname)
      const options = { hostProvided, npmRegistry: this.#options.npm?.registry }
      verifyWorkshopDependencies(view, pinned, options)
      const others = await this.#others(view.registry, signal)
      for (const other of others) verifyWorkshopDependencies(other, pinned, options)
      requireListed([view, ...others], pinned)
      return { document: acquired.document, directory: acquired.directory, release }
    } catch (error) {
      await release()
      throw error
    }
  }

  /** Check a staged project prepared for an explicit workshop install against fresh indexes. */
  async verifyInstalled(target: WorkshopTarget, directory: string, signal?: AbortSignal) {
    const { view, target: resolved } = await this.resolve(target, signal)
    const graph = (await inspectNpmProject(directory)).packages
    signal?.throwIfAborted()
    const options = { hostProvided, npmRegistry: this.#options.npm?.registry }
    if (resolved.project.kind === 'package') verifyWorkshopGraph(view, resolved, graph, options)
    else verifyWorkshopDependencies(view, graph, options)
    const others = await this.#others(view.registry, signal)
    for (const other of others) verifyWorkshopDependencies(other, graph, options)
    requireListed([view, ...others], graph)
  }

  /** Ready installations whose graph contains a version this view revokes. */
  revokedMembers(
    view: WorkshopView,
    installations: readonly { environmentId: string; members?: readonly { name: string; version: string }[] }[],
  ) {
    return installations.flatMap(installation =>
      (installation.members ?? []).flatMap(member => {
        const revoked = revocationFor(view.index, member.name, member.version)
        return revoked
          ? [
              {
                environmentId: installation.environmentId,
                name: member.name,
                version: member.version,
                reason: revoked.reason,
              },
            ]
          : []
      }),
    )
  }
}
