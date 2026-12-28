import type { BrowserEditRequest, RoomWorkshopRequest } from './browserInstall'
import type { ReportProgress } from '../content/installProgress'
import type { DependencyPreview } from '../content/environmentUpdates'
import type { PackageEnvironmentTarget } from '../content/packageTarget'
import { listBrowserEnvironments, saveBrowserPackage } from '@/services/browserWorkshopLibrary'
import { hasPreparedWebEnvironment } from '@/services/preparedWebEnvironment'
import { readPackageSources, usePackageMirrors } from '@/services/packageSources'
import {
  officialWorkshopSite,
  WorkshopClient,
  availableVersions,
  eligibleUpdate,
  resolveWorkshopTarget,
  revocationFor,
  jsdelivrGitVersionLister,
  npmVersionLister,
  workshopVersionLister,
  type WorkshopProject,
  type WorkshopCache,
  type WorkshopCacheStore,
  type WorkshopVersion,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import {
  workshopVersionSource,
  type WorkshopInstallResult,
  type WorkshopRegistryEntry,
  type WorkshopRegistryPreview,
  type WorkshopRequest,
  type WorkshopSummary,
} from '@/types/workshop'

const messages: Record<string, string> = {
  WORKSHOP_INDEX_STALE: '索引已过期，请刷新后再安装。',
  WORKSHOP_RELEASE_REVOKED: '此版本已被撤销。',
  WORKSHOP_VERSION_INVALID: '请选择明确的版本。',
  WORKSHOP_ENVIRONMENT_LATEST_REQUIRED: '环境发行包只能安装最新版本。',
  WORKSHOP_ENVIRONMENT_MISMATCH: '只能更新原工坊项目安装的环境。',
  WORKSHOP_PROJECT_UNKNOWN: '索引中没有此项目。',
  WORKSHOP_SOURCE_MISMATCH: '安装内容不是来自项目声明的仓库，已停止安装。',
  WORKSHOP_VERSION_SOURCE_CHANGED: '项目来源已更改，请刷新后重试。',
  WORKSHOP_SOURCE_UNSUPPORTED: '浏览器只能列出 GitHub 仓库的版本，请在桌面客户端查看。',
  WORKSHOP_SITES_FAILED: '无法连接工坊索引，已显示离线缓存。',
  WORKSHOP_FETCH_FAILED: '无法连接工坊索引。',
  WORKSHOP_GIT_CHECK_TIMEOUT: 'Git 检测超时，请重试。',
  WORKSHOP_GIT_FAILED: '无法读取 Git 仓库的版本。',
  WORKSHOP_INDEX_MISSING: '该地址没有工坊索引。',
  WORKSHOP_REGISTRY_MISMATCH: '工坊源标识在确认后发生变化，请重新读取。',
  WORKSHOP_URL_INVALID: '请输入 HTTPS 地址。',
  WORKSHOP_REGISTRY_EXISTS: '已添加同名工坊源。',
  WORKSHOP_REGISTRY_UNKNOWN: '找不到此工坊源。',
  GIT_REQUIRED: '请先安装 Git，再使用来自 Git 仓库的项目。',
  ENVIRONMENT_ALREADY_EXISTS: '环境标识已存在，请指定新的环境标识。',
}

export function workshopError(error: unknown) {
  const detail = error as { code?: unknown; message?: unknown } | undefined
  const raw = typeof detail?.code === 'string' ? detail.code : typeof detail?.message === 'string' ? detail.message : ''
  const code = /^[A-Z_]+/.exec(raw)?.[0] ?? ''
  return messages[code] ?? (typeof detail?.message === 'string' && detail.message ? detail.message : '工坊操作失败')
}

interface BrowserInstallRequest {
  report?: ReportProgress
  input: Extract<WorkshopRequest, { action: 'install' }>
  destination?: PackageEnvironmentTarget
  project: WorkshopProject
}

export interface WorkshopSource {
  installTarget: 'browser' | 'desktop'
  canInstall: boolean
  canManageRegistries: boolean
  checkGit?(): Promise<boolean>
  registries(): Promise<WorkshopRegistryEntry[]>
  view(registry: string, refresh: boolean): Promise<WorkshopSummary>
  /** Released versions of a listed project, newest first, without revoked ones. */
  versions(registry: string, name: string, expectedSource?: string): Promise<WorkshopVersion[]>
  preview(site: string): Promise<WorkshopRegistryPreview>
  addRegistry(site: string, id: string): Promise<string>
  removeRegistry(registry: string): Promise<void>
  install(
    input: Extract<WorkshopRequest, { action: 'install' }>,
    destination?: PackageEnvironmentTarget,
    report?: ReportProgress,
  ): Promise<WorkshopInstallResult | { browserEnvironmentId: string; plan?: DependencyPreview }>
}

function desktopSource(api: NonNullable<NonNullable<typeof window.arcadiaDesktop>['workshop']>): WorkshopSource {
  const call = async <T>(input: WorkshopRequest) => {
    const response = await api(input)
    if (response.error) throw new Error(workshopError(response.error))
    return response.result as T
  }
  const registry = (id: string) => (id === 'official' ? {} : { registry: id })
  return {
    installTarget: 'desktop',
    canInstall: true,
    canManageRegistries: true,
    checkGit: async () => (await call<{ gitAvailable: boolean }>({ action: 'git-status' })).gitAvailable,
    registries: async () => (await call<{ registries: WorkshopRegistryEntry[] }>({ action: 'registries' })).registries,
    view: (id, refresh) =>
      call({ action: refresh ? 'refresh' : 'view', ...registry(id), packageSources: readPackageSources() }),
    versions: async (id, name, expectedSource) =>
      (
        await call<{ versions: WorkshopVersion[] }>({
          action: 'versions',
          packageSources: readPackageSources(),
          ...registry(id),
          name,
          ...(expectedSource !== undefined && { expectedSource }),
        })
      ).versions,
    preview: site => call({ action: 'preview-registry', site }),
    addRegistry: async (site, id) => (await call<{ id: string }>({ action: 'add-registry', site, id })).id,
    removeRegistry: async id => {
      await call({ action: 'remove-registry', registry: id })
    },
    install: (input, destination, report) => {
      report?.({ stage: 'acquiring', name: input.name })
      return call({
        ...input,
        packageSources: input.packageSources ?? readPackageSources(),
        ...(destination && input.name === '@arcadia-eternity/data-pack-base' && { baseDestination: destination }),
      })
    },
  }
}

const storageKey = (registry: string) => 'arcadia.workshop.index.' + registry
/** Last index per registry for offline browsing in this browser. */
export function browserCacheStore(storage: Storage = window.localStorage): WorkshopCacheStore {
  return {
    async read(registry) {
      const text = storage.getItem(storageKey(registry))
      return text ? (JSON.parse(text) as WorkshopCache) : undefined
    },
    async write(registry, value) {
      storage.setItem(storageKey(registry), JSON.stringify(value))
    },
  }
}

function browserClient() {
  return new WorkshopClient({
    sites: [officialWorkshopSite(usePackageMirrors())],
    registry: 'official',
    store: browserCacheStore(),
  })
}

export async function installSelectedBrowserProject(
  { project, input, destination, report }: BrowserInstallRequest,
  listVersions: (project: WorkshopProject, signal: AbortSignal) => Promise<WorkshopVersion[]>,
) {
  report?.({ stage: 'checking', name: project.name })
  const view = await refreshBrowserInstallIndex()
  const target = resolveWorkshopTarget(view, input.name, input.version)
  if (
    project.id !== target.project.id ||
    project.kind !== target.project.kind ||
    workshopVersionSource(project.source) !== workshopVersionSource(target.project.source)
  )
    throw new Error('WORKSHOP_VERSION_SOURCE_CHANGED')
  if (target.project.kind === 'environment') {
    const latest = eligibleUpdate(
      availableVersions(view.index, target.project, await listVersions(target.project, AbortSignal.timeout(30_000))),
      '',
    )
    if (!latest || target.version !== latest) throw new Error('WORKSHOP_ENVIRONMENT_LATEST_REQUIRED')
  }
  if (project.name === '@arcadia-eternity/data-pack-base') {
    if (view.registry !== 'official' || project.kind !== 'package') throw Error('WORKSHOP_SOURCE_MISMATCH')
    const { usesWebInstallation, activateWebCatalog } = await import('@/services/webInstallation')
    if (usesWebInstallation && !destination) {
      report?.({ stage: 'acquiring', name: project.name })
      await activateWebCatalog(target)
      return { packageId: project.name }
    }
  } else if (project.kind === 'package' && !destination) {
    const { prepareWorkshopPackage } = await import('./browserPackageLibrary')
    const { pkg, tree } = await prepareWorkshopPackage(view, target, report)
    report?.({ stage: 'committing' })
    return { packageId: await saveBrowserPackage(pkg, tree) }
  }
  const { installBrowserProject } = await import('./browserInstall')
  return installBrowserProject(
    view,
    target,
    input.environmentId,
    destination,
    report,
    input.releaseUpdate === 'preview',
  )
}

export async function applyBrowserPackageEdit(request: BrowserEditRequest) {
  request.report?.({ stage: 'checking' })
  const { rebuildBrowserProject, editTransferredEnvironment } = await import('./browserInstall')
  const edited = await editTransferredEnvironment(request)
  if (edited) return { ...edited, plan: undefined }
  if (!request.versions && !request.updateDependencies) {
    const { editLibraryEnvironment } = await import('./browserPackageLibrary')
    const saved = await editLibraryEnvironment(request)
    if (saved) return { ...saved, plan: undefined }
  }
  const view = await refreshBrowserInstallIndex()
  return rebuildBrowserProject(view, request)
}

export async function prepareBrowserWorkshopRoom(request: RoomWorkshopRequest) {
  const view = await refreshBrowserInstallIndex()
  const { prepareRoomWorkshop } = await import('./browserInstall')
  return prepareRoomWorkshop(view, request)
}

export function refreshBrowserInstallIndex() {
  if (!window.isSecureContext) throw new Error('网页工坊安装需要 HTTPS 或 localhost。')
  return browserClient().refresh()
}

function browserSource(): WorkshopSource {
  const versions = workshopVersionLister({
    git: async (project, signal) => {
      if (usePackageMirrors()) return jsdelivrGitVersionLister()(project, signal)
      if (project.source.type !== 'git') throw new Error('WORKSHOP_SOURCE_UNSUPPORTED')
      const { githubVersions } = await import('./upm-browser/github')
      return githubVersions(project.source.url, signal)
    },
    npm: (project, signal) => npmVersionLister(readPackageSources().npmRegistry)(project, signal),
  })
  let current: WorkshopView | undefined
  const summarize = async (view: WorkshopView): Promise<WorkshopSummary> => ({
    registry: view.registry,
    official: true,
    freshness: view.freshness,
    checkedAt: view.checkedAt,
    error: view.error,
    projects: view.index.projects,
    revocations: view.index.revocations,
    revokedInstalled: (await listBrowserEnvironments()).flatMap(env =>
      env.packages.flatMap(({ name, version }) => {
        const revocation = revocationFor(view.index, name, version)
        return revocation ? [{ packageId: env.id, name, version, reason: revocation.reason }] : []
      }),
    ),
  })
  const unsupported = () => Promise.reject(new Error('请在桌面客户端中操作'))
  const fail = (error: unknown): never => {
    throw new Error(workshopError(error))
  }
  return {
    installTarget: 'browser',
    canInstall: hasPreparedWebEnvironment() && typeof indexedDB !== 'undefined',
    canManageRegistries: false,
    registries: async () => [{ id: 'official', site: officialWorkshopSite(usePackageMirrors()), official: true }],
    view: async (_id, refresh) => {
      try {
        const client = browserClient()
        current = (!refresh && (await client.cached())) || (await client.refresh())
        return summarize(current)
      } catch (error) {
        return fail(error)
      }
    },
    versions: async (_id, name, expectedSource) => {
      try {
        const client = browserClient()
        const view = (current ??= (await client.cached()) ?? (await client.refresh()))
        const project = view.index.projects.find(item => item.name === name)
        if (!project) return fail({ code: 'WORKSHOP_PROJECT_UNKNOWN' })
        if (expectedSource !== undefined && expectedSource !== workshopVersionSource(project.source))
          return fail({ code: 'WORKSHOP_VERSION_SOURCE_CHANGED' })
        return availableVersions(view.index, project, await versions(project, AbortSignal.timeout(30_000)))
      } catch (error) {
        return fail(error)
      }
    },
    preview: unsupported,
    addRegistry: unsupported,
    removeRegistry: unsupported,
    async install(input, destination, report) {
      const selected = current?.index.projects.find(project => project.name === input.name)
      if (!selected) throw new Error('WORKSHOP_PROJECT_UNKNOWN')
      return installSelectedBrowserProject({ project: selected, input, destination, report }, versions)
    },
  }
}

export function createWorkshopSource(desktop = window.arcadiaDesktop): WorkshopSource {
  return desktop?.workshop ? desktopSource(desktop.workshop) : browserSource()
}
