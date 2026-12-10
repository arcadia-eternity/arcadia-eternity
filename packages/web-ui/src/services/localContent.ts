import { linkEnvironmentSkins, registerEnvironmentSkins } from './skins'
import type { PreparedPersonalEnvironment } from './personalEnvironment'
import { acquireBrowserEnvironment, listBrowserEnvironments } from './browserWorkshopLibrary'
import type { ManagedEnvironmentInstallation } from '@arcadia-eternity/protocol'
import { localMediaScope, registerMediaEnvironment } from './mediaLoader'
import { getDesktopApi } from '@/utils/env'
import { validateEnvironmentContent } from './serverContentValidation'
import {
  hasPreparedWebEnvironment,
  readBuiltinWebEnvironment,
  readPreparedWebCatalog,
  readPreparedWebRuntime,
} from './preparedWebEnvironment'

export async function listPlayableBrowserEnvironments(refresh = false) {
  const [bundled, installed] = await Promise.allSettled([
    hasPreparedWebEnvironment() ? readPreparedWebCatalog(refresh) : undefined,
    listBrowserEnvironments(),
  ])
  const catalog = bundled.status === 'fulfilled' ? bundled.value : undefined
  const entries = [...(catalog?.builtins ?? []), ...(installed.status === 'fulfilled' ? installed.value : [])]
  if (!entries.length) {
    if (bundled.status === 'rejected') throw bundled.reason
    if (installed.status === 'rejected') throw installed.reason
  }
  return { entries, defaultId: catalog?.defaultEnvironment }
}

/** A captured local selection. Each consumer owns its own resource lifetime. */
export async function acquireLocalContent(environmentId?: string, refresh = false) {
  const api = getDesktopApi()
  if (!api) {
    if (environmentId?.startsWith('workshop:')) return acquireBrowserEnvironment(environmentId)
    if (!hasPreparedWebEnvironment()) return undefined
    const selected = environmentId ? await readBuiltinWebEnvironment(environmentId, refresh) : undefined
    const catalog = selected ?? (await readPreparedWebCatalog(refresh))
    const selectedId = environmentId ?? catalog.defaultEnvironment
    return {
      environmentId: selectedId,
      environmentName: selected?.environmentName ?? catalog.builtins?.find(doc => doc.id === selectedId)?.name,
      environmentVersion: catalog.environmentVersion,
      gameplayRevision: catalog.gameplayRevision,
      draftRevision: undefined,
      content: catalog.content,
      rules: catalog.rules,
      effectIds: catalog.effectIds,
      effectMarkRelations: catalog.effectMarkRelations,
      resources: catalog.resources,
      readRuntime: (signal?: AbortSignal) =>
        readPreparedWebRuntime(signal, selected?.material, catalog.runtimeRevision),
      release: async () => {},
    }
  }
  if (!api.prepareLocalContent || !api.releaseLocalContent) throw new Error('本地内容服务不可用，请重启客户端')
  const result = await api.prepareLocalContent(environmentId)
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
