import { contentTaskError } from '@/utils/contentTaskMessages'
import type { ReportProgress } from './installProgress'

interface ApplyTask {
  status: string
  error?: unknown
  progress?: number | { stage?: string; completed?: number; total?: number }
}

export async function waitForEnvironmentApply<T extends ApplyTask>(
  readTask: () => Promise<T | undefined>,
  isCurrent: () => boolean,
  report?: ReportProgress,
) {
  while (isCurrent()) {
    const task = await readTask()
    if (!isCurrent()) return
    if (!task) throw new Error('找不到任务，请刷新环境列表。')
    if (task.status === 'succeeded') return task
    if (task.status !== 'queued' && task.status !== 'running') {
      throw new Error(contentTaskError(task.error) || (task.status === 'cancelled' ? '操作已取消。' : '环境操作失败。'))
    }
    const progress = task.progress
    report?.(
      typeof progress === 'number'
        ? { stage: 'processing', completed: progress, total: 100 }
        : { ...progress, stage: progress?.stage ?? (task.status === 'queued' ? 'queued' : 'preparing') },
    )
    await new Promise(resolve => setTimeout(resolve, 750))
  }
}
