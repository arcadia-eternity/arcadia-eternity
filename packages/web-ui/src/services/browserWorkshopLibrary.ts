import { automaticInstallation } from '@/features/content/installProgress'
import type {
  ContentPackageSummary,
  EnvironmentRules,
  NativeRuntimeIdentity,
  ManagedEnvironmentDocument,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import type { SandboxEnvironment } from '@arcadia-eternity/battle/sandbox'
import { readElementCatalog, readSkillParameterCatalog } from '@arcadia-eternity/const'
import type { ManagedEnvironment, ManagedReadyEnvironmentInstallation } from '@arcadia-eternity/protocol'
import type { SkinRelease, PresentationManifest } from '@arcadia-eternity/schema'
import { mapPresentationResources } from '@arcadia-eternity/pack-loader/native'
import { registerEnvironmentSkins } from './skins'
import { acquirePackageAssets } from './resourceTransport'
import { registerMediaEnvironment } from './mediaRegistry'
import type { EffectMarkRelations } from './skillMarkRelationService'
import type { InstalledContentPackage } from '@/types/contentPackages'
import type { UpmPackage } from '@/features/workshop/upm-browser/worker'

const baseName = '@arcadia-eternity/data-pack-base'

export interface BrowserEnvironmentInfo {
  randomTeams?: boolean
  id: string
  name: string
  environmentVersion: string
  gameplayRevision: string
  editRevision: string
  previousEnvironmentVersions?: string[]
  external?: boolean
  environmentPackage?: { name: string; version: string; resolved?: string }
  direct: BrowserEnvironmentInfo['packages']
  dependencySpecs?: Record<string, string>
  packages: (ContentPackageSummary & { resolved?: string })[]
}
export interface BrowserEnvironmentMaterial {
  runtime: SandboxEnvironment
  content: ServerEnvironmentContent
  declaration?: ManagedEnvironmentDocument['rules']
  recipeDeclaration?: ManagedEnvironmentDocument['rules']
  effectIds?: string[]
  presentationRevision?: string
  runtimeIdentity?: NativeRuntimeIdentity
  lockfile?: string
  transferFiles?: Map<string, Uint8Array>
  imported?: boolean
  requires?: ManagedEnvironmentDocument['requires']
  skins?: SkinRelease[]
  assets: Map<string, Blob>
  rules: EnvironmentRules
  resources: PresentationManifest['resources']
  effectMarkRelations?: EffectMarkRelations
}

class WorkshopUpgradeBlocked extends Error {
  constructor() {
    super('请关闭其他打开本游戏的标签页后重试。')
  }
}

// Only the first open in an upgrade queue receives "blocked". Share that
// request (including a blocked rejection) until the browser finishes it.
let opening: Promise<IDBDatabase> | undefined

function openLibrary() {
  if (opening) return opening
  const open = indexedDB.open('arcadia.workshop.environments', 3)
  open.onupgradeneeded = event => {
    if (event.oldVersion === 0) {
      open.result.createObjectStore('environments', { keyPath: 'id' })
      open.result.createObjectStore('materials')
    }
    if (event.oldVersion < 2) open.result.createObjectStore('initialization')
    open.result
      .createObjectStore('packages', { keyPath: 'id' })
      .createIndex('release', ['name', 'version'], { unique: true })
    open.result.createObjectStore('packageFiles')
  }
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    let abandoned = false
    const blocked = () => {
      clearTimeout(timeout)
      abandoned = true
      reject(new WorkshopUpgradeBlocked())
    }
    // Another tab may already have queued an upgrade ahead of us.
    const timeout = setTimeout(blocked, 10_000)
    open.onblocked = blocked
    open.onsuccess = () => {
      clearTimeout(timeout)
      opening = undefined
      const db = open.result
      if (abandoned) return db.close()
      db.onversionchange = () => db.close()
      resolve(db)
    }
    open.onerror = () => {
      clearTimeout(timeout)
      opening = undefined
      reject(open.error)
    }
  })
  return opening
}

async function transact<T>(
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => IDBRequest<T>,
  stores = ['environments', 'materials'],
) {
  const db = await openLibrary()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode)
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

export interface BrowserPackageFiles {
  packages: UpmPackage[]
  direct: Record<string, string>
  archives: Map<string, Uint8Array<ArrayBuffer>>
}

const packageStores = ['packages', 'packageFiles']

export function listBrowserPackages(): Promise<InstalledContentPackage[]> {
  return transact('readonly', tx => tx.objectStore('packages').getAll(), ['packages'])
}

export async function readBrowserPackage(id: string) {
  const files: BrowserPackageFiles | undefined = await transact(
    'readonly',
    tx => tx.objectStore('packageFiles').get(id),
    ['packageFiles'],
  )
  if (!files) throw Error('找不到此版本，请刷新包库')
  return files
}

export async function saveBrowserPackage(pkg: InstalledContentPackage, files: BrowserPackageFiles) {
  await transact(
    'readwrite',
    tx => {
      const store = tx.objectStore('packages')
      const request = store.getKey(pkg.id)
      request.onsuccess = () => {
        if (request.result !== undefined) return
        store.add(pkg)
        tx.objectStore('packageFiles').add(files, pkg.id)
      }
      return request
    },
    packageStores,
  ).catch(error => {
    if (error?.name === 'ConstraintError') throw Error('此包版本已有不同材料，请使用新的版本号')
    throw error
  })
  return pkg.id
}

export function deleteBrowserPackage(id: string) {
  return transact(
    'readwrite',
    tx => {
      tx.objectStore('packages').delete(id)
      return tx.objectStore('packageFiles').delete(id)
    },
    packageStores,
  )
}

let initialization: Promise<void> | undefined

export async function refreshBrowserRecipes(signal: AbortSignal) {
  await ensureBrowserWorkspace()
  await initializeBrowserWorkspace(signal)
}

async function initializeBrowserWorkspace(refresh?: AbortSignal) {
  const { hasPreparedWebEnvironment } = await import('./preparedWebEnvironment')
  if (!hasPreparedWebEnvironment()) return
  let report: ReturnType<typeof automaticInstallation> | undefined
  try {
    const marker = await transact('readonly', tx => tx.objectStore('initialization').get('shipped'), ['initialization'])
    const imported = importedRecipes(marker)
    const { readWebInstallation, usesWebInstallation } = await import('./webInstallation')
    if (imported.length && !usesWebInstallation) return
    let shipped = usesWebInstallation ? (await readWebInstallation()).shipped : undefined
    if (refresh) {
      if (!shipped?.packages) return
      const { fetchChannelCatalog } = await import('@arcadia-eternity/content-sdk/registry-releases')
      const recipes = await fetchChannelCatalog(
        shipped.version,
        undefined,
        refresh,
        import.meta.env.VITE_ARCADIA_RELEASE_CHANNEL,
      )
      refresh.throwIfAborted()
      shipped = { ...shipped, ...recipes }
    }
    const { newerShippedRecipe, shippedBrowserInstallations, updateShippedInstallation } =
      await import('./shippedBrowserInstallations')
    const existing: BrowserEnvironmentInfo[] = await transact('readonly', tx => tx.objectStore('environments').getAll())
    const updates = existing.flatMap(info => {
      const receipt = newerShippedRecipe(info, shipped?.packages ?? [], refresh ? shipped?.version : undefined)
      return receipt ? [{ info, recipe: receipt.name }] : []
    })
    const missing = !imported.length || shipped?.environments?.some(doc => !imported.includes('workshop:' + doc.id))
    if (!missing && !updates.length) return
    report = automaticInstallation({ stage: 'preparing', name: '官方环境' })
    const installations = await shippedBrowserInstallations(shipped)
    refresh?.throwIfAborted()
    if (missing) await importMissingShippedEnvironments(installations)
    for (const [index, { info, recipe }] of updates.entries()) {
      report({ stage: 'committing', name: info.name, completed: index, total: updates.length })
      const incoming = installations.find(item => item.info.environmentPackage?.name === recipe)
      if (!incoming) continue
      const previous = await readInstallation(info.id)
      if (!previous || previous.info.editRevision !== info.editRevision) continue
      try {
        const next = await updateShippedInstallation(previous, incoming)
        await updateBrowserEnvironmentRelease(next.info, next.material, info.editRevision)
      } catch (error) {
        // Keep the previous revision if its rules cannot be prepared, or it changed in another tab.
        console.warn('无法自动更新浏览器环境', info.id, error)
      }
    }
  } finally {
    report?.()
  }
}

function importedRecipes(value: unknown): string[] {
  if (value === true) return ['workshop:builtin-server', 'workshop:training-120']
  return Array.isArray(value) ? value : []
}

async function importMissingShippedEnvironments(
  installations: { info: BrowserEnvironmentInfo; material: BrowserEnvironmentMaterial }[],
) {
  await transact(
    'readwrite',
    tx => {
      const marker = tx.objectStore('initialization')
      const environments = tx.objectStore('environments')
      const materials = tx.objectStore('materials')
      const check = marker.get('shipped')
      check.onsuccess = () => {
        const imported = new Set(importedRecipes(check.result))
        const existing = environments.getAll()
        existing.onsuccess = () => {
          for (const { info, material } of installations) {
            if (imported.has(info.id)) continue
            imported.add(info.id)
            if (
              existing.result.some(
                row =>
                  row.id === info.id ||
                  (info.environmentPackage &&
                    isExternalBrowserEnvironment(row) &&
                    row.environmentPackage?.name === info.environmentPackage.name),
              )
            )
              continue
            environments.add(info)
            materials.put(material, info.id)
          }
          marker.put([...imported], 'shipped')
        }
      }
      return check
    },
    ['initialization', 'environments', 'materials'],
  )
}

function ensureBrowserWorkspace() {
  return (initialization ??= initializeBrowserWorkspace().catch(error => {
    initialization = undefined
    throw error
  }))
}

async function readInstallation(id: string) {
  let info!: IDBRequest<BrowserEnvironmentInfo | undefined>
  const material: BrowserEnvironmentMaterial | undefined = await transact('readonly', tx => {
    info = tx.objectStore('environments').get(id)
    return tx.objectStore('materials').get(id)
  })
  if (info.result && material) return { info: info.result, material }
}

export async function readBrowserInstallation(id: string) {
  try {
    await ensureBrowserWorkspace()
  } catch (error) {
    if (error instanceof WorkshopUpgradeBlocked) throw error
    const existing = await readInstallation(id)
    if (existing) return existing
    throw error
  }
  const installed = await readInstallation(id)
  if (!installed) throw new Error('找不到浏览器环境')
  return installed
}

/** Declared dependencies. Earlier receipts only kept the installed releases. */
export function browserDeclarations(info: BrowserEnvironmentInfo): Record<string, string> {
  const base = info.packages.find(pkg => pkg.name === baseName)
  const declarations = info.dependencySpecs
    ? { ...info.dependencySpecs }
    : Object.fromEntries(info.direct.filter(pkg => pkg.name !== baseName).map(pkg => [pkg.name, pkg.version]))
  if (base && !Object.hasOwn(declarations, baseName)) declarations[baseName] = '^' + base.version
  return declarations
}

export function isExternalBrowserEnvironment(info: BrowserEnvironmentInfo) {
  return info.external ?? !!info.environmentPackage
}

async function changeBrowserInstallation(
  id: string,
  expectedRevision: string,
  change: (tx: IDBTransaction, info: BrowserEnvironmentInfo) => void,
  allowReadOnly = false,
) {
  if (!id.startsWith('workshop:')) throw new Error('请选择此浏览器安装的环境')
  let readOnly = false
  await transact('readwrite', tx => {
    const request = tx.objectStore('environments').get(id)
    request.onsuccess = () => {
      const info = request.result as BrowserEnvironmentInfo | undefined
      if (!info || info.editRevision !== expectedRevision) tx.abort()
      else if (!allowReadOnly && isExternalBrowserEnvironment(info)) {
        readOnly = true
        tx.abort()
      } else change(tx, info)
    }
    return request
  }).catch(error => {
    if (readOnly) throw new Error('环境为只读，请先复制环境')
    if (error?.name === 'AbortError') throw new Error('环境已更改，请刷新后重试。')
    throw error
  })
}

export function updateBrowserEnvironmentRelease(
  info: BrowserEnvironmentInfo,
  material: BrowserEnvironmentMaterial,
  expectedRevision: string,
) {
  return changeBrowserInstallation(
    info.id,
    expectedRevision,
    (tx, current) => {
      tx.objectStore('environments').put({
        ...info,
        randomTeams: material.rules.team?.randomPool !== undefined,
        external: isExternalBrowserEnvironment(current),
      })
      tx.objectStore('materials').put(material, info.id)
    },
    true,
  )
}

export function deleteBrowserEnvironment(id: string, expectedRevision: string) {
  return changeBrowserInstallation(
    id,
    expectedRevision,
    tx => {
      tx.objectStore('environments').delete(id)
      tx.objectStore('materials').delete(id)
    },
    true,
  )
}

export async function saveBrowserEnvironment(
  info: BrowserEnvironmentInfo,
  material: BrowserEnvironmentMaterial,
  expectedRevision: string | null,
) {
  info = { ...info, randomTeams: material.rules.team?.randomPool !== undefined }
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
    try {
      await ensureBrowserWorkspace()
    } catch (error) {
      if (error instanceof WorkshopUpgradeBlocked) throw error
      const existing: BrowserEnvironmentInfo[] = await transact('readonly', tx =>
        tx.objectStore('environments').getAll(),
      )
      if (!existing.length) throw error
      return existing
    }
    return await transact('readonly', tx => tx.objectStore('environments').getAll())
  } catch (error) {
    // Browsers can expose IndexedDB while disallowing persistent storage for this origin.
    if (error instanceof DOMException && ['SecurityError', 'InvalidStateError', 'UnknownError'].includes(error.name))
      return []
    throw error
  }
}

export async function acquireBrowserEnvironment(id: string) {
  return leaseBrowserInstallation(await readBrowserInstallation(id))
}

// Consumes a fresh installation. Resource URLs are scoped to this lease only.
export async function leaseBrowserInstallation({
  info: entry,
  material,
}: {
  info: BrowserEnvironmentInfo
  material: BrowserEnvironmentMaterial
}) {
  const id = entry.id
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
      packages: entry.packages,
      rules: material.rules,
      content: material.content,
      resources: material.resources,
      effectIds: material.effectIds,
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

export function browserWorkspaceSnapshot(
  entry: BrowserEnvironmentInfo,
  material?: BrowserEnvironmentMaterial,
  content: ServerEnvironmentContent | undefined = material?.content,
) {
  const direct = entry.direct
  const revision = entry.editRevision
  const document: ManagedEnvironmentDocument = {
    schemaVersion: 2,
    id: entry.id.slice('workshop:'.length),
    name: entry.name,
    packages: browserDeclarations(entry),
    sources: [],
    requires: material?.requires ?? {},
    rules: material?.declaration ?? material?.rules ?? { schemaVersion: 2 },
  }
  const environment: ManagedEnvironment = {
    document,
    revision,
    builtin: false,
    readOnly: isExternalBrowserEnvironment(entry),
  }
  const installation: ManagedReadyEnvironmentInstallation = {
    installationId: entry.id,
    workspaceId: 'browser',
    environmentId: document.id,
    document,
    draftRevision: revision,
    environmentVersion: entry.environmentVersion,
    contentRevision: material?.runtime.revision ?? entry.gameplayRevision,
    status: 'ready',
    createdAt: 0,
    packages: entry.packages,
    members: entry.packages.map(pkg => ({
      ...pkg,
      projectId: pkg.projectId ?? '',
      namespace: pkg.namespace ?? '',
      direct: direct.some(item => item.name === pkg.name),
      dependencies: [],
      requiredBy: [],
    })),
    ...(content && {
      contentCatalog: {
        species: content.species,
        skills: content.skills,
        marks: content.marks,
        stages: content.enhancements ?? [],
      },
      elementCatalog: readElementCatalog(material?.runtime.data ?? content),
      skillParameters: material ? readSkillParameterCatalog(material.runtime.data) : content.skillParameters,
    }),
  }
  return { installation, environment }
}
