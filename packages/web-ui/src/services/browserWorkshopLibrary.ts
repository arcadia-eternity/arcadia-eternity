import type {
  EnvironmentRules,
  NativeRuntimeIdentity,
  ManagedEnvironmentDocument,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import type { SandboxEnvironment } from '@arcadia-eternity/battle/sandbox'
import type { SkinRelease, PresentationManifest } from '@arcadia-eternity/schema'
import { mapPresentationResources } from '@arcadia-eternity/pack-loader/native'
import { registerEnvironmentSkins } from './skins'
import { acquirePackageAssets } from './resourceTransport'
import { registerMediaEnvironment } from './mediaRegistry'
import type { EffectMarkRelations } from './skillMarkRelationService'

export interface BrowserEnvironmentInfo {
  id: string
  name: string
  environmentVersion: string
  gameplayRevision: string
  editRevision?: string
  environmentPackage?: { name: string; version: string; resolved?: string }
  direct?: BrowserEnvironmentInfo['packages']
  packages: { name: string; version: string; resolved?: string; namespace?: string; projectId?: string }[]
}
export interface BrowserEnvironmentMaterial {
  runtime: SandboxEnvironment
  content: ServerEnvironmentContent
  declaration?: ManagedEnvironmentDocument['rules']
  effectIds?: string[]
  presentationRevision?: string
  runtimeIdentity?: NativeRuntimeIdentity
  lockfile?: string
  skins?: SkinRelease[]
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

export async function readBrowserInstallation(id: string) {
  let info!: IDBRequest<BrowserEnvironmentInfo | undefined>
  const material: BrowserEnvironmentMaterial | undefined = await transact('readonly', tx => {
    info = tx.objectStore('environments').get(id)
    return tx.objectStore('materials').get(id)
  })
  if (!info.result || !material) throw new Error('找不到浏览器环境')
  return { info: info.result, material }
}

export function browserDirectPackages(info: BrowserEnvironmentInfo) {
  // Earlier releases stored the selected workshop project first in the receipt.
  return info.direct ?? info.packages.slice(0, 1)
}

async function changeBrowserInstallation(
  id: string,
  expectedRevision: string,
  change: (tx: IDBTransaction, info: BrowserEnvironmentInfo) => void,
) {
  if (!id.startsWith('workshop:')) throw new Error('请选择此浏览器安装的环境')
  await transact('readwrite', tx => {
    const request = tx.objectStore('environments').get(id)
    request.onsuccess = () => {
      const info = request.result as BrowserEnvironmentInfo | undefined
      if (!info || (info.editRevision ?? info.environmentVersion) !== expectedRevision) tx.abort()
      else change(tx, info)
    }
    return request
  }).catch(error => {
    if (error?.name === 'AbortError') throw new Error('环境已更改，请刷新后重试。')
    throw error
  })
}

export function deleteBrowserEnvironment(id: string, expectedRevision: string) {
  return changeBrowserInstallation(id, expectedRevision, tx => {
    tx.objectStore('environments').delete(id)
    tx.objectStore('materials').delete(id)
  })
}

export function renameBrowserEnvironment(id: string, expectedRevision: string, name: string) {
  return changeBrowserInstallation(id, expectedRevision, (tx, info) => {
    tx.objectStore('environments').put({ ...info, name, editRevision: crypto.randomUUID() })
  })
}

export async function saveBrowserEnvironment(
  info: BrowserEnvironmentInfo,
  material: BrowserEnvironmentMaterial,
  expectedRevision: string | null,
) {
  if (expectedRevision !== null) {
    return changeBrowserInstallation(info.id, expectedRevision, tx => {
      tx.objectStore('environments').put(info)
      tx.objectStore('materials').put(material, info.id)
    })
  }
  await transact('readwrite', tx => {
    tx.objectStore('environments').add(info)
    return tx.objectStore('materials').put(material, info.id)
  }).catch(error => {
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
  const { info: entry, material } = await readBrowserInstallation(id)
  const owned = acquirePackageAssets(material.assets)
  let unregister: (() => void) | undefined
  let releaseSkins: (() => void) | undefined
  const release = async () => {
    releaseSkins?.()
    unregister?.()
    owned.release()
  }
  try {
    const { resolve } = owned
    for (const kind of ['species', 'skills', 'marks'] as const)
      for (const row of material.content[kind])
        if (row.presentation)
          row.presentation = mapPresentationResources(row.presentation, ref => {
            if (typeof ref !== 'string') throw new Error('工坊资源引用无效')
            return resolve(ref)
          })
    for (const resource of material.resources) resource.source = resolve(resource.source)
    unregister = registerMediaEnvironment(material.content, entry.environmentVersion, material.resources, true)
    if (material.skins?.length) {
      const urls: Record<string, string> = {}
      for (const pack of material.skins)
        for (const row of pack.resources)
          if (row.kind === 'file') urls[row.sha256] = resolve('arcadia-resource:' + row.sha256)
      releaseSkins = registerEnvironmentSkins(
        material.content,
        entry.name,
        material.skins.map(pack => ({ pack, urls })),
      )
    }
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
