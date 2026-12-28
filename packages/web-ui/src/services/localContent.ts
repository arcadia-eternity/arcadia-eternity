import { linkEnvironmentSkins, registerEnvironmentSkins } from './skins'
import type { PreparedPersonalEnvironment } from './personalEnvironment'
import {
  acquireBrowserEnvironment,
  isExternalBrowserEnvironment,
  listBrowserEnvironments,
  listBrowserPackages,
} from './browserWorkshopLibrary'
import type { ContentPackageSummary, ManagedEnvironmentInstallation } from '@arcadia-eternity/protocol'
import { localMediaScope, registerMediaEnvironment } from './mediaLoader'
import { getDesktopApi } from '@/utils/env'
import { validateEnvironmentContent } from './serverContentValidation'
import { hasPreparedWebEnvironment } from './preparedWebEnvironment'

export async function listPlayableBrowserEnvironments() {
  const entries = await listBrowserEnvironments()
  return {
    entries,
    defaultId:
      entries.find(
        entry =>
          isExternalBrowserEnvironment(entry) &&
          entry.environmentPackage?.name === '@arcadia-eternity/environment-default',
      )?.id ?? entries[0]?.id,
  }
}

export async function listBattlePackages() {
  const api = getDesktopApi()
  const library = api ? ((await api.listContentPackages?.())?.packages ?? []) : await listBrowserPackages()
  return library
    .filter(entry => !entry.bundled && !entry.error && entry.name !== '@arcadia-eternity/data-pack-base')
    .map(({ id, title, name, version }) => ({ id, label: (title || name) + ' · ' + version }))
}

/** A captured local selection. Each consumer owns its own resource lifetime. */
export async function acquireLocalContent(
  environmentId?: string,
  packages: string[] = [],
  signal = new AbortController().signal,
) {
  const api = getDesktopApi()
  if (!api) {
    if (packages.length) {
      if (!environmentId) throw Error('请先选择本地环境')
      const { acquireBrowserBattlePackages } = await import('@/features/workshop/browserPackageLibrary')
      return acquireBrowserBattlePackages(
        environmentId.startsWith('workshop:') ? environmentId : 'workshop:' + environmentId,
        packages,
        signal,
        async names => {
          const { ElMessageBox } = await import('element-plus')
          signal.throwIfAborted()
          return ElMessageBox.confirm('允许本场对战运行以下内容包的效果？' + names.join('、'), '附加内容包', {
            confirmButtonText: '允许',
            cancelButtonText: '取消',
          }).then(
            () => true,
            () => false,
          )
        },
      )
    }
    if (environmentId)
      return acquireBrowserEnvironment(
        environmentId.startsWith('workshop:') ? environmentId : 'workshop:' + environmentId,
      )
    if (!hasPreparedWebEnvironment()) return undefined
    const { defaultId } = await listPlayableBrowserEnvironments()
    if (!defaultId) throw new Error('请选择已安装的环境')
    return acquireBrowserEnvironment(defaultId)
  }
  if (!api.prepareLocalContent || !api.releaseLocalContent) throw new Error('本地内容服务不可用，请重启客户端')
  const result = packages.length
    ? await api.prepareLocalContent(environmentId, packages)
    : await api.prepareLocalContent(environmentId)
  let runtime: ReturnType<NonNullable<typeof api.readLocalRuntime>> | undefined
  let releaseSkins: (() => void) | undefined
  let releaseMedia: (() => void) | undefined
  let released = false
  const release = async () => {
    if (released) return
    released = true
    releaseSkins?.()
    releaseMedia?.()
    await api.releaseLocalContent!(result.token)
  }
  try {
    validateEnvironmentContent(result.content)
    if (result.skins?.length)
      releaseSkins = registerEnvironmentSkins(
        result.content,
        result.environmentName ?? result.environmentId ?? '本地',
        result.skins,
      )
    releaseMedia = registerMediaEnvironment(
      result.content,
      localMediaScope(
        ['desktop', result.environmentId, result.environmentVersion ?? result.gameplayRevision],
        result.packages,
        result.resources,
      ),
      result.resources,
      true,
    )
    return {
      environmentId: result.environmentId,
      environmentName: result.environmentName,
      environmentVersion: result.environmentVersion,
      gameplayRevision: result.gameplayRevision,
      draftRevision: result.draftRevision,
      packages: result.packages,
      content: result.content,
      rules: result.rules,
      effectMarkRelations: result.content.effectMarkRelations,
      effectIds: result.content.effectIds,
      resources: result.resources ?? [],
      async readRuntime() {
        if (released) throw new Error('本地内容会话已释放')
        if (result.environment) return result.environment
        if (!api.readLocalRuntime) throw new Error('本地运行材料服务不可用，请重启客户端')
        return (runtime ??= api.readLocalRuntime(result.token).catch(error => {
          runtime = undefined
          throw error
        }))
      },
      release,
    }
  } catch (error) {
    await release()
    throw error
  }
}

export type LocalBattleContent = Omit<NonNullable<Awaited<ReturnType<typeof acquireLocalContent>>>, 'packages'> & {
  packages?: readonly ContentPackageSummary[]
}

/** Only the local lease owns the skin URLs. The portable bundle stays independent of them. */
export async function attachRoomSkins(
  prepared: PreparedPersonalEnvironment,
  signal: AbortSignal,
  environmentId?: string,
) {
  const version = prepared.share?.installationVersion
  if (!version || signal.aborted) return
  // The room picker also lists browser installations inside Electron.
  const acquire = environmentId?.startsWith('workshop:') ? acquireBrowserEnvironment : acquireLocalContent
  const local = await (environmentId ? acquire(environmentId) : acquireLocalContentVersion(version)).catch(
    () => undefined,
  )
  if (!local) return
  const unlink =
    !signal.aborted && local.environmentVersion === version && linkEnvironmentSkins(local.content, prepared.content)
  if (!unlink) {
    await local.release().catch(console.error)
    return
  }
  const release = prepared.release
  let released = false
  const dispose = () => {
    if (released) return
    released = true
    signal.removeEventListener('abort', dispose)
    unlink()
    void local.release().catch(console.error)
    release()
  }
  prepared.release = dispose
  signal.addEventListener('abort', dispose, { once: true })
}

/** Resolve by version across installations, then verify the capture in case the installation changed. */
export async function acquireLocalContentVersion(version: string, preferredId?: string) {
  const api = getDesktopApi()
  let ids: string[] = []
  if (api?.localEnvironment) {
    const snapshot = await api.localEnvironment({ action: 'snapshot' })
    const result = snapshot.result as { installations: ManagedEnvironmentInstallation[] } | undefined
    ids =
      result?.installations.flatMap(item =>
        item.status === 'ready' && item.environmentVersion === version ? [item.environmentId] : [],
      ) ?? []
  } else if (!api) {
    const { entries } = await listPlayableBrowserEnvironments()
    ids = entries.filter(item => item.environmentVersion === version).map(item => item.id)
  }
  for (const id of new Set([...ids, ...(preferredId ? [preferredId] : [])])) {
    const captured = await acquireLocalContent(id).catch(() => undefined)
    if (captured?.environmentVersion === version) return captured
    await captured?.release()
  }
}
