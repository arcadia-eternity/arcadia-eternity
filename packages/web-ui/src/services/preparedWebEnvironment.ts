import { usesWebInstallation, readWebInstallation } from './webInstallation'
import { localMediaScope, registerMediaEnvironment } from './mediaLoader'
import type { SandboxEnvironment } from '@arcadia-eternity/battle/sandbox'
import {
  digestJson,
  environmentVersion,
  gameplayRevision,
  mapPresentationResources,
} from '@arcadia-eternity/pack-loader/native'
import { validateEnvironmentRules } from '@arcadia-eternity/content-sdk/environment-rules'
import type { EnvironmentRules, NativeRuntimeIdentity, ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import type { PresentationManifest } from '@arcadia-eternity/schema'
import { isDesktop } from '@/utils/env'
import { publicHttpUrl, readResourceBytes } from './resourceTransport'
import { readEnvironmentJson } from './serverEnvironment'
import { validateEnvironmentContent } from './serverContentValidation'
import type { EffectMarkRelations } from './skillMarkRelationService'

type PreparedWebPackage = { name: string; version: string; namespace?: string }

type BuiltinWebEnvironment = {
  id: string
  name: string
  material: string
  packages: PreparedWebPackage[]
  rules: EnvironmentRules
  environmentVersion?: string
  gameplayRevision: string
}

export type PreparedCatalog = {
  shippedRevision?: string
  releaseRevision?: string
  presentationRevision?: string
  packages?: { name: string; version: string }[]
  defaultEnvironment?: string
  builtins?: BuiltinWebEnvironment[]
  rules?: EnvironmentRules
  content: ServerEnvironmentContent
  effectIds?: string[]
  effectMarkRelations?: EffectMarkRelations
  resources: PresentationManifest['resources']
  environmentVersion?: string
  gameplayRevision: string
  runtimeIdentity?: NativeRuntimeIdentity
  runtimeRevision: string
}

export function hasPreparedWebEnvironment(): boolean {
  return (
    !isDesktop &&
    import.meta.env.VITE_PREPARED_ENVIRONMENT === '1' &&
    !import.meta.env.VITE_PACK_REF?.trim() &&
    !import.meta.env.VITE_API_BASE?.trim()
  )
}

const webRoot = () => new URL(import.meta.env.BASE_URL, window.location.href)
const mediaReleases = new Map<string, () => void>()
const catalogs = new Map<string, { promise: Promise<PreparedCatalog>; ready: boolean }>()
let runtime: SandboxEnvironment | undefined

if (typeof window !== 'undefined')
  window.addEventListener('arcadia-web-content-updated', () => {
    catalogs.clear()
    runtime = undefined
  })

/** Stores share the decoded catalog for this bundled environment. */
export function readPreparedWebCatalog(refresh = false): Promise<PreparedCatalog> {
  if (refresh) runtime = undefined
  return readMaterialCatalog('environment', refresh)
}

function readMaterialCatalog(material: string, refresh = false): Promise<PreparedCatalog> {
  const catalog = catalogs.get(material)
  if (catalog && (!refresh || !catalog.ready)) return catalog.promise
  const root = webRoot()
  const entry = {
    ready: false,
    promise: (usesWebInstallation
      ? readWebInstallation().then(value => structuredClone(value.catalog))
      : readEnvironmentJson<PreparedCatalog>(new URL(material + '/catalog.json', root).href, fetch, undefined, true)
    ).then(async value => {
      const rules = validateEnvironmentRules(value?.rules)
      validateEnvironmentContent(value?.content, { includeRuleDetails: true })
      if (!Array.isArray(value.resources) || typeof value.runtimeRevision !== 'string' || !value.runtimeRevision)
        throw new Error('本机展示资源索引无效')
      const legacy = !value.runtimeIdentity
      if (legacy) {
        const material = /^(.+)\/effects:[a-f0-9]{64}$/.exec(value.runtimeRevision)
        if (material) {
          const metadata = await readEnvironmentJson<{
            build: Pick<NativeRuntimeIdentity, 'coreBuildId' | 'registryBuildId'>
          }>(new URL('dist/catalog.json', root).href, fetch, undefined, true)
          value.runtimeIdentity = {
            kind: 'native-v4',
            contentRevision: material[1],
            coreBuildId: metadata.build.coreBuildId,
            registryBuildId: metadata.build.registryBuildId,
          }
        }
      }
      if (value.runtimeIdentity) {
        const identity = value.runtimeIdentity
        const revision = await gameplayRevision(identity, value.runtimeRevision, rules)
        if (
          identity.kind !== 'native-v4' ||
          !identity.coreBuildId ||
          !identity.registryBuildId ||
          !identity.contentRevision ||
          ((!legacy || value.gameplayRevision !== undefined) && value.gameplayRevision !== revision)
        )
          throw new Error('网页环境的规则或材料与玩法版本不符')
        if (
          value.environmentVersion !== undefined &&
          (!value.presentationRevision ||
            environmentVersion(revision, value.presentationRevision) !== value.environmentVersion)
        )
          throw new Error('网页环境的展示材料与版本不符')
        value.gameplayRevision = revision
      } else {
        value.gameplayRevision = 'legacy:' + (await digestJson({ material: value.runtimeRevision, rules }))
      }
      const resolve = (source: string) => {
        const path = source.startsWith('pack-assets/') ? source.split('/').map(encodeURIComponent).join('/') : source
        return publicHttpUrl(new URL(path, root).href).href
      }
      for (const kind of ['species', 'skills', 'marks'] as const)
        for (const row of value.content[kind])
          if (row.presentation)
            row.presentation = mapPresentationResources(row.presentation, reference => {
              if (typeof reference !== 'string') throw new Error('本机展示资源引用无效')
              return resolve(reference)
            })
      for (const resource of value.resources) resource.source = resolve(resource.source)
      if (value.builtins !== undefined) {
        if (
          !Array.isArray(value.builtins) ||
          new Set(value.builtins.map(doc => doc.id)).size !== value.builtins.length ||
          !value.builtins.some(doc => doc.id === value.defaultEnvironment) ||
          value.builtins.some(doc => !doc.name || !/^environment(?:\/[a-z0-9][a-z0-9_-]{0,79})?$/.test(doc.material))
        )
          throw new Error('网页内置环境清单无效')
      }
      mediaReleases.get(material)?.()
      mediaReleases.set(
        material,
        registerMediaEnvironment(
          value.content,
          localMediaScope(
            [root.href, material, value.environmentVersion ?? value.gameplayRevision],
            value.packages,
            value.resources,
          ),
          value.resources,
          true,
        ),
      )
      entry.ready = true
      return value
    }),
  }
  catalogs.set(material, entry)
  void entry.promise.catch(() => {
    if (catalogs.get(material) === entry) catalogs.delete(material)
  })
  return entry.promise
}

export async function readBuiltinWebEnvironment(id: string, refresh = false) {
  const catalog = await readPreparedWebCatalog(refresh)
  const definition = catalog.builtins?.find(doc => doc.id === id)
  if (!definition) throw new Error('找不到所选的网页内置环境')
  const material =
    definition.material === 'environment' ? catalog : await readMaterialCatalog(definition.material, refresh)
  const rules = validateEnvironmentRules(definition.rules)
  if (
    !material.runtimeIdentity ||
    (await gameplayRevision(material.runtimeIdentity, material.runtimeRevision, rules)) !==
      definition.gameplayRevision ||
    (definition.environmentVersion !== undefined &&
      (!material.presentationRevision ||
        environmentVersion(definition.gameplayRevision, material.presentationRevision) !==
          definition.environmentVersion))
  )
    throw new Error('网页环境的规则或材料与玩法版本不符')
  return {
    ...material,
    rules,
    environmentName: definition.name,
    gameplayRevision: definition.gameplayRevision,
    environmentVersion: definition.environmentVersion,
    material: definition.material,
  }
}

/** The shipped environment carries its own executable recipe alongside its display catalog. */
export async function readPreparedWebRuntime(
  signal?: AbortSignal,
  material = 'environment',
  capturedRevision?: string,
): Promise<SandboxEnvironment> {
  signal?.throwIfAborted()
  const explicit = capturedRevision === undefined && import.meta.env.VITE_RUNTIME_REF?.trim()
  if (!explicit && !hasPreparedWebEnvironment()) throw new Error('当前环境缺少本地对战运行材料')
  const expected = explicit ? undefined : (capturedRevision ?? (await readMaterialCatalog(material)).runtimeRevision)
  signal?.throwIfAborted()
  if (runtime && expected === runtime.revision) return runtime
  const url = explicit || new URL(material + '/runtime.json', webRoot()).href
  const value: SandboxEnvironment =
    usesWebInstallation && !explicit
      ? (await readWebInstallation()).runtime
      : JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(
            await readResourceBytes(url, { signal, bundledEnvironment: !explicit, idleTimeoutMs: 60_000 }),
          ),
        )
  signal?.throwIfAborted()
  if (
    typeof value?.revision !== 'string' ||
    (expected !== undefined && value.revision !== expected) ||
    !Array.isArray(value.modules) ||
    !Array.isArray(value.data?.species) ||
    !Array.isArray(value.data.skills) ||
    !Array.isArray(value.data.marks)
  )
    throw new Error('本地对战运行材料无效')
  if (expected !== undefined) runtime = value
  return value
}
