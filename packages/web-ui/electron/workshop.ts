import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { fileWorkshopCacheStore, gitVersionLister, readWorkshopLockGraph } from '@arcadia-eternity/pack-loader/node'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  OFFICIAL_REGISTRY,
  officialWorkshopSite,
  WorkshopClient,
  assertGraphNotRevoked,
  availableVersions,
  eligibleUpdate,
  fetchWorkshopIndex,
  npmVersionLister,
  registryIdPattern,
  resolveWorkshopTarget,
  matchesWorkshopSource,
  parseLockedGit,
  revocationFor,
  verifyWorkshopDependencies,
  verifyWorkshopGraph,
  workshopPackageSpec,
  workshopSite,
  workshopVersionLister,
  type WorkshopCacheStore,
  type WorkshopFetch,
  type WorkshopGraphPackage,
  type WorkshopVersionLister,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import {
  workshopVersionSource,
  type WorkshopPackageSources,
  type WorkshopRequest,
  type WorkshopResult,
  type WorkshopSummary,
} from '../src/types/workshop.ts'

export type { WorkshopRequest }

const exec = promisify(execFile)

/** The host always materializes the official base from its own shipped or cached copy. */
const hostProvided = (item: { name: string }) => item.name === '@arcadia-eternity/data-pack-base'

interface InstalledPackage {
  id: string
  name: string
  version: string
  graph?: WorkshopGraphPackage[]
}
export interface WorkshopHost {
  installBaseInEnvironment?(
    destination: NonNullable<Extract<WorkshopRequest, { action: 'install' }>['baseDestination']>,
    version: string,
    verify: (graph: WorkshopGraphPackage[]) => void,
    packageSources: WorkshopPackageSources,
  ): Promise<{ operationId: string }>
  listPackages(): Promise<InstalledPackage[]>
  installPackage(
    spec: string,
    verify: (graph: WorkshopGraphPackage[]) => void,
    packageSources: WorkshopPackageSources,
  ): Promise<string>
  installEnvironment(
    spec: string,
    environmentId: string | undefined,
    verify: (recipe: { directory: string }) => Promise<void>,
    verifyGraph: (graph: WorkshopGraphPackage[]) => void,
    verifySkin: (name: string, version: string) => void,
    packageSources: WorkshopPackageSources,
    expectedRevision?: string,
    releaseUpdate?: 'preview' | { token: string },
    releasePackage?: { name: string; version: string },
  ): Promise<{ operationId: string }>
}

const summary = (view: WorkshopView): Omit<WorkshopSummary, 'revokedInstalled' | 'official'> => ({
  registry: view.registry,
  freshness: view.freshness,
  checkedAt: view.checkedAt,
  error: view.error,
  // Only the bundled official registry may mark projects as official.
  projects:
    view.registry === OFFICIAL_REGISTRY
      ? view.index.projects
      : view.index.projects.map(project => ({ ...project, official: false })),
  revocations: view.index.revocations,
})

interface StoredRegistry {
  site: string
  addedAt: string
}
const environmentIdPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/
const requestError = () => new Error('WORKSHOP_REQUEST_INVALID')
const defaultPackageSources = {
  npmRegistry: 'https://registry.npmmirror.com/',
  githubGitMirror: 'https://gitclone.com/github.com/',
}

export function parsePackageSources(value: unknown): WorkshopPackageSources {
  if (value === undefined) return defaultPackageSources
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some(key => !['npmRegistry', 'githubGitMirror'].includes(key))
  )
    throw requestError()
  const sources = value as { npmRegistry?: unknown; githubGitMirror?: unknown }
  const npmRegistry = sourceUrl(sources.npmRegistry)
  if (sources.githubGitMirror === undefined) return { npmRegistry }
  const githubGitMirror = sourceUrl(sources.githubGitMirror)
  if (!githubGitMirror.endsWith('/github.com/')) throw requestError()
  return { npmRegistry, githubGitMirror }
}

function sourceUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw requestError()
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw requestError()
  return url.href.endsWith('/') ? url.href : url.href + '/'
}
function exactKeys(input: object, allowed: string[]) {
  if (Object.keys(input).some(key => !allowed.includes(key))) throw requestError()
}
function registryField(value: unknown) {
  if (value === undefined) return OFFICIAL_REGISTRY
  if (typeof value !== 'string' || !registryIdPattern.test(value)) throw requestError()
  return value
}
function siteField(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw requestError()
  return workshopSite(value)
}
function stringField(value: unknown, max = 256) {
  if (typeof value !== 'string' || !value || value.length > max) throw requestError()
  return value
}
function verifySkinSource(views: WorkshopView[], name: string, version: string) {
  for (const view of views) {
    assertGraphNotRevoked(view, [{ name, version }])
    const listed = view.index.projects.find(item => item.name === name)
    if (listed && (listed.kind !== 'skin' || listed.source.type !== 'npm')) throw Error('WORKSHOP_SOURCE_MISMATCH')
  }
}

/**
 * Workshop indexes for the desktop client: the official index plus third-party indexes the user added. Versions come
 * live from each project's Git or npm source. Only a fresh index authorizes an install.
 */
export class DesktopWorkshop {
  readonly #host: WorkshopHost
  readonly #directory: string
  readonly #store: WorkshopCacheStore
  readonly #fetch: WorkshopFetch | undefined
  readonly #now: (() => number) | undefined
  readonly #officialSites: string[] | undefined
  readonly #versions?: WorkshopVersionLister
  readonly #clients = new Map<string, WorkshopClient>()
  #registries?: Promise<Record<string, StoredRegistry>>
  #tail = Promise.resolve()

  constructor(options: {
    directory: string
    host: WorkshopHost
    fetch?: WorkshopFetch
    now?: () => number
    officialSites?: string[]
    versions?: WorkshopVersionLister
  }) {
    this.#host = options.host
    this.#directory = options.directory
    this.#store = fileWorkshopCacheStore(join(options.directory, 'index'))
    this.#fetch = options.fetch
    this.#now = options.now
    this.#officialSites = options.officialSites
    this.#versions = options.versions
  }

  get #file() {
    return join(this.#directory, 'registries.json')
  }
  #load() {
    this.#registries ??= readFile(this.#file, 'utf8').then(
      text => JSON.parse(text) as Record<string, StoredRegistry>,
      error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
        throw error
      },
    )
    return this.#registries
  }
  async #save(registries: Record<string, StoredRegistry>) {
    await mkdir(this.#directory, { recursive: true, mode: 0o700 })
    const temp = join(this.#directory, `.registries.${randomUUID()}.tmp`)
    try {
      await writeFile(temp, JSON.stringify(registries, null, 2), { flag: 'wx', mode: 0o600 })
      await rename(temp, this.#file)
    } catch (error) {
      await rm(temp, { force: true })
      throw error
    }
    this.#registries = Promise.resolve(registries)
  }
  #exclusive<T>(run: () => Promise<T>) {
    const next = this.#tail.then(run)
    this.#tail = next.then(
      () => {},
      () => {},
    )
    return next
  }

  async #client(registry: string, sources: WorkshopPackageSources = defaultPackageSources) {
    const officialSite = officialWorkshopSite(!!sources.githubGitMirror)
    const key = registry === OFFICIAL_REGISTRY ? officialSite : registry
    let client = this.#clients.get(key)
    if (client) return client
    const sites =
      registry === OFFICIAL_REGISTRY ? (this.#officialSites ?? [officialSite]) : [(await this.#load())[registry]?.site]
    if (!sites[0]) throw new Error('WORKSHOP_REGISTRY_UNKNOWN')
    client = new WorkshopClient({
      sites: sites as string[],
      registry,
      store: this.#store,
      fetch: this.#fetch,
      now: this.#now,
    })
    this.#clients.set(key, client)
    return client
  }

  #versionLister(sources: WorkshopPackageSources): WorkshopVersionLister {
    return (
      this.#versions ??
      workshopVersionLister({
        git: gitVersionLister({ githubGitMirror: sources.githubGitMirror }),
        npm: npmVersionLister(sources.npmRegistry, this.#fetch),
      })
    )
  }

  async #versionsFor(view: WorkshopView, projectName: string, sources: WorkshopPackageSources) {
    const project = view.index.projects.find(item => item.name === projectName)
    if (!project) throw new Error('WORKSHOP_PROJECT_UNKNOWN')
    const listed = await this.#versionLister(sources)(project, AbortSignal.timeout(60_000))
    return availableVersions(view.index, project, listed)
  }

  async #installed(view: WorkshopView) {
    return (await this.#host.listPackages()).flatMap(item => {
      const graph = item.graph ?? [{ name: item.name, version: item.version }]
      return graph.flatMap(pkg => {
        const revoked = revocationFor(view.index, pkg.name, pkg.version)
        return revoked ? [{ packageId: item.id, name: pkg.name, version: pkg.version, reason: revoked.reason }] : []
      })
    })
  }

  /** Fresh views of the target registry and, for third-party installs, the official one when it is reachable. */
  async #checkers(view: WorkshopView, sources: WorkshopPackageSources) {
    if (view.registry === OFFICIAL_REGISTRY) return [view]
    const official = await (await this.#client(OFFICIAL_REGISTRY, sources)).refresh().catch(() => undefined)
    return official?.freshness === 'fresh' ? [view, official] : [view]
  }

  /** Use fresh indexes when reachable, then cached indexes for offline installs. */
  async #projectViews(signal?: AbortSignal, sources?: WorkshopPackageSources) {
    const registries = [OFFICIAL_REGISTRY, ...Object.keys(await this.#load())]
    const views: WorkshopView[] = []
    for (const registry of registries) {
      // A registry removed while this check runs is no longer consulted.
      const client = await this.#client(registry, sources).catch(() => undefined)
      if (!client) continue
      const view = await client
        .refresh(AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]))
        .catch(async () => {
          signal?.throwIfAborted()
          return client.cached().catch(() => undefined)
        })
      if (view) views.push(view)
    }
    return views
  }

  skinVerifier(signal: AbortSignal) {
    let views: Promise<WorkshopView[]> | undefined
    return async (name: string, version: string) => {
      views ??= this.#projectViews(signal)
      verifySkinSource(await views, name, version)
    }
  }

  async checkProject(directory: string, signal?: AbortSignal, sources?: WorkshopPackageSources) {
    const views = await this.#projectViews(signal, sources)
    if (!views.length) return
    // The validator that runs next checks this lock against the installed tree.
    const graph = await readWorkshopLockGraph(directory)
    signal?.throwIfAborted()
    for (const view of views) assertGraphNotRevoked(view, graph)
  }

  async roomSources(
    pins: { name: string; version: string; resolved: string }[],
    signal: AbortSignal,
    settings: WorkshopPackageSources = defaultPackageSources,
  ) {
    if (!Array.isArray(pins) || !pins.length || pins.length > 32) throw requestError()
    const view = await (await this.#client(OFFICIAL_REGISTRY, settings)).refresh(signal)
    const sources = pins.map(pin => {
      const target = resolveWorkshopTarget(view, stringField(pin.name, 214), stringField(pin.version))
      if (
        !matchesWorkshopSource(target.project, stringField(pin.resolved, 2048), {
          version: target.version,
          npmRegistry: settings.npmRegistry,
        })
      )
        throw new Error('WORKSHOP_SOURCE_MISMATCH')
      const git = parseLockedGit(pin.resolved)
      return {
        ...target,
        spec: git ? 'git+' + git.repository + '.git#' + git.commit : target.version,
        resolved: pin.resolved,
      }
    })
    return {
      sources,
      verify(graph: WorkshopGraphPackage[]) {
        verifyWorkshopDependencies(view, graph, { hostProvided, npmRegistry: settings.npmRegistry })
        for (const item of sources.filter(item => item.project.kind === 'package')) {
          if (
            !graph.some(
              row =>
                row.name === item.project.name &&
                row.version === item.version &&
                (row.resolved === item.resolved ||
                  (parseLockedGit(row.resolved)?.commit &&
                    parseLockedGit(row.resolved)?.commit === parseLockedGit(item.resolved)?.commit)),
            )
          )
            throw new Error('WORKSHOP_SOURCE_MISMATCH')
        }
      },
    }
  }

  async request(input: WorkshopRequest): Promise<WorkshopResult> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw requestError()
    switch (input.action) {
      case 'git-status': {
        exactKeys(input, ['action'])
        try {
          const { stdout } = await exec('git', ['--version'], { timeout: 10_000, windowsHide: true })
          return { gitAvailable: /^git version \d/.test(stdout) }
        } catch (error) {
          if ((error as { killed?: boolean }).killed) throw new Error('WORKSHOP_GIT_CHECK_TIMEOUT')
          return { gitAvailable: false }
        }
      }
      case 'registries': {
        exactKeys(input, ['action'])
        const stored = await this.#load()
        return {
          registries: [
            { id: OFFICIAL_REGISTRY, site: this.#officialSites?.[0] ?? officialWorkshopSite(false), official: true },
            ...Object.entries(stored).map(([id, entry]) => ({
              id,
              site: entry.site,
              official: false,
              addedAt: entry.addedAt,
            })),
          ],
        }
      }
      case 'preview-registry': {
        exactKeys(input, ['action', 'site'])
        const site = siteField(input.site)
        const index = await fetchWorkshopIndex(site, this.#fetch)
        return { id: index.registry, site, projects: index.projects.length, generatedAt: index.generatedAt }
      }
      case 'add-registry': {
        exactKeys(input, ['action', 'site', 'id'])
        const site = siteField(input.site)
        const id = registryField(input.id)
        const index = await fetchWorkshopIndex(site, this.#fetch)
        if (index.registry !== id) throw new Error('WORKSHOP_REGISTRY_MISMATCH')
        return this.#exclusive(async () => {
          const stored = await this.#load()
          if (id === OFFICIAL_REGISTRY || stored[id]) throw new Error('WORKSHOP_REGISTRY_EXISTS')
          await this.#save({ ...stored, [id]: { site, addedAt: new Date(this.#now?.() ?? Date.now()).toISOString() } })
          return { id }
        })
      }
      case 'remove-registry': {
        exactKeys(input, ['action', 'registry'])
        const registry = registryField(input.registry)
        if (registry === OFFICIAL_REGISTRY) throw requestError()
        return this.#exclusive(async () => {
          const { [registry]: removed, ...rest } = await this.#load()
          if (!removed) throw new Error('WORKSHOP_REGISTRY_UNKNOWN')
          await this.#save(rest)
          this.#clients.delete(registry)
          await rm(join(this.#directory, 'index', registry + '.json'), { force: true })
          return { id: registry }
        })
      }
      case 'view':
      case 'refresh': {
        exactKeys(input, ['action', 'registry', 'packageSources'])
        const client = await this.#client(registryField(input.registry), parsePackageSources(input.packageSources))
        const view =
          input.action === 'view' ? ((await client.cached()) ?? (await client.refresh())) : await client.refresh()
        return {
          ...summary(view),
          official: view.registry === OFFICIAL_REGISTRY,
          revokedInstalled: await this.#installed(view),
        }
      }
      case 'versions': {
        exactKeys(input, ['action', 'registry', 'name', 'expectedSource', 'packageSources'])
        const name = stringField(input.name, 214)
        const sources = parsePackageSources(input.packageSources)
        const client = await this.#client(registryField(input.registry), sources)
        const view = (await client.cached()) ?? (await client.refresh())
        const project = view.index.projects.find(item => item.name === name)
        if (!project) throw new Error('WORKSHOP_PROJECT_UNKNOWN')
        if (input.expectedSource !== undefined && input.expectedSource !== workshopVersionSource(project.source))
          throw new Error('WORKSHOP_VERSION_SOURCE_CHANGED')
        return { versions: await this.#versionsFor(view, name, sources) }
      }
      case 'install': {
        exactKeys(input, [
          'action',
          'registry',
          'name',
          'version',
          'environmentId',
          'expectedRevision',
          'baseDestination',
          'releaseUpdate',
          'expectedSource',
          'packageSources',
        ])
        const name = stringField(input.name, 214)
        const version = stringField(input.version)
        const sources = parsePackageSources(input.packageSources)
        if (
          input.environmentId !== undefined &&
          (typeof input.environmentId !== 'string' ||
            !environmentIdPattern.test(input.environmentId) ||
            input.environmentId === 'default')
        )
          throw requestError()
        if (
          input.expectedRevision !== undefined &&
          (typeof input.expectedRevision !== 'string' ||
            !input.expectedRevision ||
            typeof input.environmentId !== 'string')
        )
          throw requestError()
        const view = await (await this.#client(registryField(input.registry), sources)).refresh()
        const target = resolveWorkshopTarget(view, name, version)
        if (input.baseDestination !== undefined && (!hostProvided(target.project) || target.project.kind !== 'package'))
          throw requestError()
        if (
          input.releaseUpdate !== undefined &&
          (target.project.kind !== 'environment' ||
            !input.expectedRevision ||
            (input.releaseUpdate !== 'preview' && !stringField(input.releaseUpdate?.token, 64)))
        )
          throw requestError()
        if (input.expectedSource !== undefined && input.expectedSource !== workshopVersionSource(target.project.source))
          throw new Error('WORKSHOP_VERSION_SOURCE_CHANGED')
        if (target.project.kind === 'environment') {
          const latest = eligibleUpdate(await this.#versionsFor(view, name, sources), '')
          if (!latest || target.version !== latest) throw new Error('WORKSHOP_ENVIRONMENT_LATEST_REQUIRED')
        }
        const checkers = await this.#checkers(view, sources)
        // The spec names the declared source, so npm fetches the root from that repository or registry.
        if (target.project.kind === 'skin') throw Error('WORKSHOP_KIND_MISMATCH')
        const spec = workshopPackageSpec(target.project, target.version)
        if (target.project.kind === 'package') {
          if (input.environmentId !== undefined) throw requestError()
          if (
            hostProvided(target.project) &&
            (view.registry !== OFFICIAL_REGISTRY || target.project.source.type !== 'npm')
          )
            throw new Error('WORKSHOP_SOURCE_MISMATCH')
          if (input.baseDestination !== undefined) {
            const destination = input.baseDestination
            if (
              !destination ||
              !this.#host.installBaseInEnvironment ||
              !environmentIdPattern.test(stringField(destination.id, 80)) ||
              !stringField(destination.name, 80).trim() ||
              (destination.revision !== null && !stringField(destination.revision))
            )
              throw requestError()
            return this.#host.installBaseInEnvironment(
              destination,
              version,
              graph => {
                const options = { hostProvided, npmRegistry: sources.npmRegistry }
                verifyWorkshopGraph(view, target, graph, options)
                for (const other of checkers.slice(1)) verifyWorkshopDependencies(other, graph, options)
              },
              sources,
            )
          }
          return {
            packageId: await this.#host.installPackage(
              spec,
              graph => {
                verifyWorkshopGraph(view, target, graph, { npmRegistry: sources.npmRegistry })
                for (const other of checkers.slice(1))
                  verifyWorkshopDependencies(other, graph, { npmRegistry: sources.npmRegistry })
              },
              sources,
            ),
          }
        }
        return this.#host.installEnvironment(
          spec,
          input.environmentId,
          async recipe => {
            const pinned = await readWorkshopLockGraph(recipe.directory)
            for (const checker of checkers)
              verifyWorkshopDependencies(checker, pinned, { hostProvided, npmRegistry: sources.npmRegistry })
          },
          graph => {
            for (const checker of checkers)
              verifyWorkshopDependencies(checker, graph, { hostProvided, npmRegistry: sources.npmRegistry })
          },
          (name, version) => verifySkinSource(checkers, name, version),
          sources,
          input.expectedRevision,
          input.releaseUpdate,
          { name, version },
        )
      }
    }
    throw requestError()
  }
}
