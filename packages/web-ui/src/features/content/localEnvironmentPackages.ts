import { waitForEnvironmentApply } from './waitForEnvironmentApply'
import type { ReportProgress } from './installProgress'
import type { ManagedEnvironment } from '@/types/management'
import type { PackageEnvironmentTarget } from './packageTarget'
import { authorCall, type AuthorJob } from '@/features/authoring/types'
import { contentTaskError } from '@/utils/contentTaskMessages'
import { createLocalContentLibraryClient } from './contentLibraryClient'
import { packageJoinRequest, planPackageJoin } from './packageTarget'
export { libraryDependencySpec } from './packageTarget'
import type { InstalledContentPackage } from '@/types/contentPackages'
import type { WorkshopPackageSources } from '@/types/workshop'
import { readPackageSources } from '@/services/packageSources'

export async function localEnvironmentRequest<T>(input: Record<string, unknown>): Promise<T> {
  const api = window.arcadiaDesktop?.localEnvironment
  if (!api) throw new Error('离线环境库需要桌面客户端')
  const response = await api(
    input.action === 'apply' || input.action === 'add-package'
      ? { ...input, packageSources: input.packageSources ?? readPackageSources() }
      : input,
  )
  if (response.error) throw new Error(contentTaskError(response.error))
  return response.result as T
}

export async function installProjectBuild(id: string, report?: ReportProgress) {
  report?.({ stage: 'building' })
  const jobs = () => authorCall<AuthorJob[]>({ action: 'jobs', id })
  let job = (await jobs()).find(item => item.kind === 'pack' || item.kind === 'release')
  if (!job || job.stale || !['succeeded', 'queued', 'running'].includes(job.state))
    job = await authorCall<AuthorJob>({ action: 'start', kind: 'pack', id })
  const jobId = job.jobId
  while (job && ['queued', 'running'].includes(job.state)) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    job = (await jobs()).find(item => item.jobId === jobId)
  }
  if (job?.state !== 'succeeded' || job.stale)
    throw new Error(job?.diagnostics?.[0]?.message || '构建未完成或已过期，请在创作工作台查看任务。')
  report?.({ stage: 'installing' })
  const result = await authorCall<{ packageId: string }>({ action: 'install-built-author-pack', id, jobId })
  const snapshot = await createLocalContentLibraryClient(window.arcadiaDesktop)?.list()
  const pkg = snapshot?.packages.find(pkg => pkg.id === result.packageId && !pkg.error)
  if (!pkg) throw new Error('找不到刚安装的内容包。')
  return pkg
}

/** Acquired files can be cached, but joining succeeds only after the environment has been prepared. */
export async function joinLocalPackage(
  target: PackageEnvironmentTarget,
  pkg: Pick<InstalledContentPackage, 'name' | 'version' | 'source'>,
  allowDownload = false,
  report?: ReportProgress,
  packageSources?: WorkshopPackageSources,
) {
  report?.({ stage: 'preparing', name: target.name })
  const snapshot =
    target.revision === null || target.copyOnJoin
      ? await localEnvironmentRequest<{
          environments: ManagedEnvironment[]
          builtinEnvironmentAliases?: Record<string, string>
        }>({ action: 'snapshot' })
      : undefined
  const origin = snapshot?.environments.find(item => item.document.id === target.id)
  if (target.copyOnJoin && !origin) throw new Error('找不到来源环境')
  const { destination, copyFrom } = planPackageJoin(
    target,
    origin && {
      id: origin.document.id,
      name: origin.document.name,
      revision: origin.revision,
      copyOnJoin: origin.builtin || origin.readOnly,
    },
  )
  const base =
    snapshot?.environments.find(
      item => item.builtin && item.document.id === snapshot.builtinEnvironmentAliases?.default,
    ) ?? snapshot?.environments.find(item => item.builtin)
  const input = packageJoinRequest(destination, pkg, (copyFrom ? origin : base)?.document, copyFrom?.revision)
  const { operationId } = await localEnvironmentRequest<{ operationId: string }>({
    ...input,
    allowDownload,
    ...(packageSources && { packageSources }),
  })
  let selectedEnvironmentId: string | undefined
  await waitForEnvironmentApply(
    async () => {
      const snapshot = await localEnvironmentRequest<{
        selectedEnvironmentId?: string
        operations: { id: string; status: string; error?: unknown }[]
      }>({ action: 'snapshot' })
      selectedEnvironmentId = snapshot.selectedEnvironmentId
      return snapshot.operations.find(job => job.id === operationId)
    },
    () => true,
    report,
  )
  return { ...destination, selected: selectedEnvironmentId === destination.id }
}
