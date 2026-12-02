import type { EnvironmentRules, ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import type { SandboxEnvironment } from '@arcadia-eternity/battle/sandbox'
import type { PresentationManifest } from '@arcadia-eternity/schema'
import { mapPresentationResources } from '@arcadia-eternity/pack-loader/native'
import { registerOwnedResource } from './resourceTransport'
import { registerMediaEnvironment } from './mediaRegistry'
import type { EffectMarkRelations } from './skillMarkRelationService'

export interface BrowserEnvironmentInfo {
  id: string
  name: string
  environmentVersion: string
  gameplayRevision: string
  editRevision?: string
  direct?: BrowserEnvironmentInfo['packages']
  packages: { name: string; version: string; resolved?: string; namespace?: string; projectId?: string }[]
}
export interface BrowserEnvironmentMaterial {
  runtime: SandboxEnvironment
  content: ServerEnvironmentContent
  lockfile?: string
  assets: Map<string, Blob>
  rules: EnvironmentRules
  resources: PresentationManifest['resources']
  effectMarkRelations?: EffectMarkRelations
}

async function openLibrary() {
  const open = indexedDB.open('arcadia.workshop.environments', 1)
  open.onupgradeneeded = () => {
    open.result.createObjectStore('environments', { keyPath: 'id' })
    open.result.createObjectStore('materials')
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T>) {
  const db = await openLibrary()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['environments', 'materials'], mode)
      tx.onabort = () => reject(tx.error ?? new DOMException('工坊存储写入中止', 'AbortError'))
      let result: IDBRequest<T>
      try {
        result = run(tx)
      } catch (error) {
        tx.abort()
        reject(error)
        return
      }
      tx.oncomplete = () => resolve(result.result)
    })
  } finally {
    db.close()
  }
}

export async function readBrowserInstallInputs(id: string) {
  let info!: IDBRequest<BrowserEnvironmentInfo | undefined>
  const material: BrowserEnvironmentMaterial | undefined = await transact('readonly', tx => {
    info = tx.objectStore('environments').get(id)
    return tx.objectStore('materials').get(id)
  })
  if (!info.result || !material) throw new Error('找不到浏览器环境')
  return { info: info.result, lockfile: material.lockfile }
}

export async function saveBrowserEnvironment(
  info: BrowserEnvironmentInfo,
  material: BrowserEnvironmentMaterial,
  expectedRevision: string | null,
) {
  await transact('readwrite', tx => {
    const store = tx.objectStore('environments')
    if (expectedRevision !== null) {
      const check = store.get(info.id)
      check.onsuccess = () => {
        const old = check.result as BrowserEnvironmentInfo | undefined
        if (!old || (old.editRevision ?? old.environmentVersion) !== expectedRevision) tx.abort()
        else store.put(info)
      }
    } else store.add(info)
    return tx.objectStore('materials').put(material, info.id)
  }).catch(error => {
    if (expectedRevision !== null && (!error || error.name === 'AbortError'))
      throw new Error('环境已更改，请重新选择。')
    if (error?.name === 'ConstraintError') throw new Error('ENVIRONMENT_ALREADY_EXISTS')
    throw error
  })
}

export async function listBrowserEnvironments(): Promise<BrowserEnvironmentInfo[]> {
  if (typeof indexedDB === 'undefined') return []
  try {
    return await transact('readonly', tx => tx.objectStore('environments').getAll())
  } catch (error) {
    // Browsers can expose IndexedDB while disallowing persistent storage for this origin.
    if (error instanceof DOMException && ['SecurityError', 'InvalidStateError', 'UnknownError'].includes(error.name))
      return []
    throw error
  }
}

export async function acquireBrowserEnvironment(id: string) {
  let info!: IDBRequest<BrowserEnvironmentInfo | undefined>
  const material: BrowserEnvironmentMaterial | undefined = await transact('readonly', tx => {
    info = tx.objectStore('environments').get(id)
    return tx.objectStore('materials').get(id)
  })
  const entry = info.result
  if (!entry || !material) throw new Error('找不到已安装的工坊环境')
  const owned = new Map<string, ReturnType<typeof registerOwnedResource>>()
  let unregister: (() => void) | undefined
  const release = async () => {
    unregister?.()
    for (const value of owned.values()) value.release()
    owned.clear()
  }
  try {
    for (const [key, blob] of material.assets) owned.set(key, registerOwnedResource(blob))
    const resolve = (source: string) => owned.get(source)?.url ?? source
    for (const kind of ['species', 'skills', 'marks'] as const)
      for (const row of material.content[kind])
        if (row.presentation)
          row.presentation = mapPresentationResources(row.presentation, ref => {
            if (typeof ref !== 'string') throw new Error('工坊资源引用无效')
            return resolve(ref)
          })
    for (const resource of material.resources) resource.source = resolve(resource.source)
    unregister = registerMediaEnvironment(material.content, entry.environmentVersion, material.resources, true)
    return {
      environmentId: id,
      environmentName: entry.name,
      environmentVersion: entry.environmentVersion,
      gameplayRevision: entry.gameplayRevision,
      draftRevision: undefined,
      rules: material.rules,
      content: material.content,
      resources: material.resources,
      effectMarkRelations: material.effectMarkRelations,
      readRuntime: async (signal?: AbortSignal) => {
        signal?.throwIfAborted()
        return material.runtime
      },
      release,
    }
  } catch (error) {
    await release()
    throw error
  }
}
