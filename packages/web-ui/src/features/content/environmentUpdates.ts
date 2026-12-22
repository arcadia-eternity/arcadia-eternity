import semver from 'semver'
import {
  dependencySource,
  dependencyUpdateRange,
  eligibleUpdate,
  matchesWorkshopSource,
  parseDependencySpec,
  revocationFor,
  type DependencySelection,
  type WorkshopProject,
} from '@arcadia-eternity/pack-loader/workshop'
import { workshopVersionSource } from '@/types/workshop'
import { isDesktop } from '@/utils/env'
import type { WorkshopSource } from '../workshop/workshopSource'
import type { ManagedEnvironment, ManagedEnvironmentInstallation } from '@/types/management'
import { automaticInstallation, type ReportProgress } from './installProgress'

export type UpdateSource = Pick<WorkshopSource, 'registries' | 'view' | 'versions'>
/** Native recipe receipts may store the exact source declaration instead of a tarball or commit. */
export function matchesEnvironmentSource(
  project: WorkshopProject,
  target: { version: string; resolved?: string },
  npmRegistry: string,
) {
  const spec = parseDependencySpec(target.resolved)
  if (spec?.type === 'range') return project.source.type === 'npm' && spec.range === target.version
  if (spec?.type === 'git' && spec.range)
    return project.source.type === 'git' && project.source.url === spec.repository && spec.range === target.version
  return matchesWorkshopSource(project, target.resolved, { version: target.version, npmRegistry })
}
export interface DependencyPreview {
  changes: { name: string; before?: string; after?: string; source?: string }[]
  rules?: { name: string; before?: string; after?: string }[]
  apply: (report: ReportProgress) => Promise<void>
}
export type PreviewDependencies = (
  environment: ManagedEnvironment,
  selection: DependencySelection,
  report: ReportProgress,
) => Promise<DependencyPreview>
export type DependencyRequest = DependencySelection | { token: string }
export type PreparedUpdate = Pick<DependencyPreview, 'changes' | 'rules'> & { token: string }
export interface UpdateRow {
  name: string
  spec: string
  current?: string
  next?: string
  outside?: string
  reason?: string
  failed?: boolean
  newSource?: string
}

export async function checkDependencies(
  source: UpdateSource,
  environment: ManagedEnvironment,
  installation: ManagedEnvironmentInstallation | undefined,
  report: ReportProgress,
  signal: AbortSignal,
) {
  const members = installation?.status === 'ready' ? (installation.members ?? []) : []
  const rows: UpdateRow[] = Object.entries(environment.document.packages).map(([name, spec]) => {
    const member = members.find(item => item.name === name && item.direct) ?? members.find(item => item.name === name)
    return { name, spec, current: member?.version }
  })
  const views = new Map<string, ReturnType<UpdateSource['view']>>()
  let registries: Awaited<ReturnType<UpdateSource['registries']>> | undefined
  let completed = 0
  for (const row of rows) {
    signal.throwIfAborted()
    report({ stage: 'checking', completed: completed++, total: rows.length, name: row.name })
    const range = dependencyUpdateRange(row.spec)
    if (!range) {
      row.reason = '已固定'
      continue
    }
    try {
      if (!row.current || !semver.valid(row.current)) throw new Error('缺少已安装版本')
      const previousSource = dependencySource(row.spec)
      registries ??= await source.registries()
      let failure = '工坊未收录'
      for (const registry of registries) {
        signal.throwIfAborted()
        try {
          if (!views.has(registry.id)) views.set(registry.id, source.view(registry.id, true))
          const view = await views.get(registry.id)!
          if (view.freshness !== 'fresh') {
            failure = '索引已过期'
            continue
          }
          const project = view.projects.find(item => item.name === row.name && item.kind !== 'skin')
          if (!project) continue
          const currentSource = workshopVersionSource(project.source)
          const changed = currentSource !== previousSource
          const versions = await source.versions(registry.id, row.name, currentSource)
          const revoked = (version: string) => !!revocationFor(view, row.name, version)
          if (!versions.length) {
            failure = '没有可用发行版'
            continue
          }
          row.next = eligibleUpdate(versions, row.current, range, revoked, changed)
          if (changed && row.next) row.newSource = currentSource
          const latest = eligibleUpdate(versions, row.current, undefined, revoked)
          if (latest && !semver.satisfies(latest, range)) row.outside = latest
          if (!row.next) row.reason = revoked(row.current) ? '当前版本已撤销' : '范围内无更新'
          failure = ''
          break
        } catch (cause) {
          failure = cause instanceof Error ? cause.message : '检查失败'
        }
      }
      if (failure) throw new Error(failure)
    } catch (cause) {
      row.reason = cause instanceof Error ? cause.message : '检查失败'
      row.failed = true
    }
  }
  return rows
}

export async function newestWorkshopUpdate(
  workshop: Pick<WorkshopSource, 'versions'>,
  registry: string,
  project: WorkshopProject,
  current: string,
  revoked: (version: string) => boolean = () => false,
) {
  const versions = await workshop.versions(registry, project.name, workshopVersionSource(project.source))
  if (!versions.length) throw new Error('没有可用发行版')
  const next = eligibleUpdate(
    versions,
    current,
    undefined,
    version => revoked(version) || (project.kind === 'environment' && !!semver.prerelease(version)),
  )
  if (!next && revoked(current)) throw new Error('当前版本已撤销')
  return next
}

/** Refresh the official environment catalog and prepare any new upstream environment releases. */
export async function updateOfficialEnvironments(signal: AbortSignal) {
  signal.throwIfAborted()
  if (isDesktop) {
    const done = automaticInstallation({ stage: 'refreshing', name: '官方环境' })
    try {
      await window.arcadiaDesktop!.refreshOfficialEnvironments!()
    } finally {
      done()
    }
  } else {
    const { refreshBrowserRecipes } = await import('@/services/browserWorkshopLibrary')
    await refreshBrowserRecipes(signal)
  }
  signal.throwIfAborted()
}
