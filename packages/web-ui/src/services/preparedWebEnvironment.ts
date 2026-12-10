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
import type {
  ContentPackageSummary,
  EnvironmentRules,
  NativeRuntimeIdentity,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import type { PresentationManifest } from '@arcadia-eternity/schema'
import { isDesktop } from '@/utils/env'
import { publicHttpUrl, readResourceBytes } from './resourceTransport'
import { readEnvironmentJson } from './serverEnvironment'
import { validateEnvironmentContent } from './serverContentValidation'
import type { EffectMarkRelations } from './skillMarkRelationService'

export type PreparedCatalog = {
  presentationRevision?: string
  packages?: ContentPackageSummary[]
  project?: { id: string; name: string }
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
let releaseMedia: (() => void) | undefined
let catalog: { promise: Promise<PreparedCatalog>; ready: boolean } | undefined
let runtime: SandboxEnvironment | undefined

if (typeof window !== 'undefined')
  window.addEventListener('arcadia-web-content-updated', () => {
    catalog = undefined
    runtime = undefined
  })

export function readPreparedWebCatalog(refresh = false): Promise<PreparedCatalog> {
  if (catalog && (!refresh || !catalog.ready)) return catalog.promise
  if (refresh) runtime = undefined
  const root = webRoot()
  const entry = {
    ready: false,
    promise: (usesWebInstallation
      ? readWebInstallation().then(value => resolveWebCatalog(value.catalog))
      : readEnvironmentJson<PreparedCatalog>(new URL('environment/catalog.json', root).href, fetch, undefined, true)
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
      if (!usesWebInstallation) value = resolveWebCatalog(value)
      releaseMedia?.()
      releaseMedia = registerMediaEnvironment(
        value.content,
        localMediaScope(
          [root.href, value.environmentVersion ?? value.gameplayRevision],
          value.packages,
          value.resources,
        ),
        value.resources,
        true,
      )
      entry.ready = true
      return value
    }),
  }
  catalog = entry
  void entry.promise.catch(() => {
    if (catalog === entry) catalog = undefined
  })
  return entry.promise
}

export function resolveWebCatalog(catalog: PreparedCatalog): PreparedCatalog {
  const value = structuredClone(catalog)
  const root = webRoot()
  const resolve = (source: string) => publicHttpUrl(new URL(source, root).href).href
  for (const kind of ['species', 'skills', 'marks'] as const)
    for (const row of value.content[kind])
      if (row.presentation)
        row.presentation = mapPresentationResources(row.presentation, reference => {
          if (typeof reference !== 'string') throw new Error('本机展示资源引用无效')
          return resolve(reference)
        })
  for (const resource of value.resources) resource.source = resolve(resource.source)
  return value
}

/** Read the runtime used to import a shipped installation or assemble a package. */
export async function readPreparedWebRuntime(
  signal?: AbortSignal,
  capturedRevision?: string,
): Promise<SandboxEnvironment> {
  signal?.throwIfAborted()
  if (!hasPreparedWebEnvironment()) throw new Error('当前环境缺少本地对战运行材料')
  const expected = capturedRevision ?? (await readPreparedWebCatalog()).runtimeRevision
  signal?.throwIfAborted()
  if (expected === runtime?.revision) return runtime
  const value = usesWebInstallation
    ? (await readWebInstallation()).runtime
    : await fetchWebRuntime(new URL('environment/runtime.json', webRoot()).href, true, signal)
  signal?.throwIfAborted()
  if (value?.revision !== expected) throw new Error('本地对战运行材料无效')
  return (runtime = validateWebRuntime(value))
}

export async function readExplicitWebRuntime(signal?: AbortSignal): Promise<SandboxEnvironment> {
  const url = import.meta.env.VITE_RUNTIME_REF?.trim()
  if (!url) throw new Error('当前环境缺少本地对战运行材料')
  return validateWebRuntime(await fetchWebRuntime(url, false, signal))
}

async function fetchWebRuntime(url: string, bundledEnvironment: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const bytes = await readResourceBytes(url, { signal, bundledEnvironment, idleTimeoutMs: 60_000 })
  signal?.throwIfAborted()
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as SandboxEnvironment
}

function validateWebRuntime(value: SandboxEnvironment) {
  if (
    typeof value?.revision !== 'string' ||
    !Array.isArray(value.modules) ||
    !Array.isArray(value.data?.species) ||
    !Array.isArray(value.data.skills) ||
    !Array.isArray(value.data.marks)
  )
    throw new Error('本地对战运行材料无效')
  return value
}
