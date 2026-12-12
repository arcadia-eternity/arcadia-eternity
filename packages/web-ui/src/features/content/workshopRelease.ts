import type { WorkshopSource } from '../workshop/workshopSource'
import type { EnvironmentReleaseTarget } from './EnvironmentReleaseUpdates.vue'
import type { DependencyPreview, PreparedUpdate } from './environmentUpdates'
import type { ReportProgress } from './installProgress'
import { localEnvironmentRequest } from './localEnvironmentPackages'
import { waitForEnvironmentApply } from './waitForEnvironmentApply'

/** Both entry points must commit the same materials that the player reviewed. */
export async function workshopRelease(
  source: WorkshopSource,
  target: EnvironmentReleaseTarget,
  version: string,
  registry: string,
  expectedSource: string,
  report: ReportProgress,
  preview: boolean,
  isCurrent: () => boolean,
): Promise<DependencyPreview | undefined> {
  const request = { action: 'install' as const, registry, name: target.packageName, version, expectedSource }
  if (source.installTarget === 'browser') {
    const result = await source.install(
      { ...request, ...(preview && { releaseUpdate: 'preview' as const }) },
      { id: target.id, name: target.name, revision: target.revision },
      report,
    )
    if (!('browserEnvironmentId' in result) || (preview && !result.plan)) throw new Error('工坊未返回环境更新结果')
    return result.plan
  }
  async function submit(notify: ReportProgress, releaseUpdate?: 'preview' | { token: string }) {
    const result = await source.install(
      {
        ...request,
        environmentId: target.id,
        expectedRevision: target.revision,
        ...(releaseUpdate && { releaseUpdate }),
      },
      undefined,
      notify,
    )
    if (!('operationId' in result)) throw new Error('工坊未返回环境更新任务')
    type Job = { id: string; status: string; error?: unknown; result?: { updatePreview?: PreparedUpdate } }
    return waitForEnvironmentApply(
      async () =>
        (await localEnvironmentRequest<{ operations: Job[] }>({ action: 'snapshot' })).operations.find(
          job => job.id === result.operationId,
        ),
      isCurrent,
      notify,
    )
  }
  const job = await submit(report, preview ? 'preview' : undefined)
  if (!preview) return
  const plan = job?.result?.updatePreview
  if (!plan) throw new Error('无法预览更新')
  return {
    changes: plan.changes,
    rules: plan.rules,
    async apply(notify) {
      await submit(notify, { token: plan.token })
    },
  }
}
