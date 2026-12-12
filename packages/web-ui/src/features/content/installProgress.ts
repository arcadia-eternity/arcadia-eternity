import { shallowRef } from 'vue'

export interface InstallProgress {
  stage: string
  completed?: number
  total?: number
  bytes?: number
  totalBytes?: number
  name?: string
  message?: string
}
export type ReportProgress = (progress: InstallProgress) => void

export const stageLabels: Record<string, string> = {
  queued: '排队中',
  checking: '检查版本',
  resolving: '解析依赖',
  acquiring: '获取安装包',
  installing: '下载并安装',
  verifying: '校验安装包',
  capturing: '保存材料',
  preparing: '准备环境',
  committing: '应用更改',
  reviewing: '确认安装权限',
  recording: '保存安装记录',
  building: '构建内容包',
  importing: '导入环境',
  media: '导入缓存资源',
  refreshing: '刷新环境',
  processing: '处理中',
}

export function useInstallProgress() {
  const progress = shallowRef<InstallProgress>()
  const report: ReportProgress = value => {
    progress.value = value
  }
  return { progress, report }
}

// Startup can prepare the catalog and its environments concurrently.
const automatic = new Map<symbol, InstallProgress>()
export const automaticProgress = shallowRef<InstallProgress>()
export function automaticInstallation(initial: InstallProgress) {
  const id = Symbol()
  const report = (value?: InstallProgress) => {
    if (value) automatic.set(id, value)
    else automatic.delete(id)
    automaticProgress.value = [...automatic.values()].at(-1)
  }
  report(initial)
  return report
}
