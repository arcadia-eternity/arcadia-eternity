import {
  environmentPaths,
  environmentSummaryMediaType,
  PROTOCOL_VERSION,
  type ServerEnvironmentListing,
  type ServerEnvironmentResources,
} from '@arcadia-eternity/protocol'
import { sha256Hex } from '@arcadia-eternity/const'
import { LRUCache } from 'lru-cache'
import { assertServerProtocol } from './serverProtocol'
import { SharedReads } from './sharedRead'
import { registerMediaEnvironment } from './mediaRegistry'
import { METADATA_MAX_BYTES, publicHttpUrl, readResourceBytes } from './resourceTransport'
import {
  validateEnvironmentContent,
  validateEnvironmentDescriptor,
  validateMetadataTree,
} from './serverContentValidation'
import type { ResourceReference } from '@arcadia-eternity/schema'
import { mapPresentationResources } from '@arcadia-eternity/pack-loader/native'
import type {
  ServerEnvironmentAcceptance,
  ServerEnvironmentContent,
  ServerEnvironmentDescriptor,
} from '@arcadia-eternity/protocol'

/** The catalog belongs to the connected server, not to this browser's package workspace. */
export function environmentServerUrl(value: string): string {
  const url = new URL(value, globalThis.location?.href ?? 'http://localhost/')
  if (url.protocol === 'ws:') url.protocol = 'http:'
  if (url.protocol === 'wss:') url.protocol = 'https:'
  if (url.username || url.password || (url.protocol !== 'http:' && url.protocol !== 'https:'))
    throw new Error('不支持的服务器地址')
  url.pathname = url.pathname.replace(/\/+$/, '')
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/$/, '')
}

export async function readEnvironmentJson<T>(
  url: string,
  request: typeof fetch,
  signal?: AbortSignal,
  bundledEnvironment = false,
): Promise<T> {
  const bytes = await readResourceBytes(url, { maxBytes: METADATA_MAX_BYTES, signal, bundledEnvironment }, request)
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  validateMetadataTree(value)
  return value as T
}

function createReads() {
  return {
    lists: new SharedReads<ServerEnvironmentListing[]>(),
    contents: new SharedReads<ServerEnvironmentContent>(),
    manifests: new SharedReads<ServerEnvironmentResources>(),
    displays: new SharedReads<ServerEnvironmentContent>(),
    content: new LRUCache<string, ServerEnvironmentContent>({ max: 4 }),
    manifest: new LRUCache<string, ServerEnvironmentResources>({ max: 4 }),
    display: new LRUCache<string, { digest: string; content: ServerEnvironmentContent }>({ max: 4 }),
  }
}
const caches = new WeakMap<typeof fetch, ReturnType<typeof createReads>>()
function reads(request: typeof fetch) {
  let cache = caches.get(request)
  if (!cache) caches.set(request, (cache = createReads()))
  return cache
}

async function readDocument<T>(url: string, request: typeof fetch, signal: AbortSignal, digest?: string) {
  const load = (cache: RequestCache) =>
    readResourceBytes(url, { maxBytes: METADATA_MAX_BYTES, signal, cache }, (input, options) =>
      request.call(globalThis, input, { ...options, headers: { Accept: environmentSummaryMediaType } }),
    )
  let bytes = await load('no-cache')
  if (digest && sha256Hex(bytes) !== digest) {
    bytes = await load('reload')
    if (sha256Hex(bytes) !== digest) throw new Error('服务器环境版本校验失败，请重新加载')
  }
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  validateMetadataTree(value)
  return value as T
}

export function validateListing(item: ServerEnvironmentListing) {
  if (!item || typeof item !== 'object') throw new Error('服务器环境摘要无效')
  if ('resourcesSha256' in item || 'contentSha256' in item) {
    if (
      !('resourcesSha256' in item) ||
      'resources' in item ||
      'remoteResources' in item ||
      ![item.contentSha256, item.resourcesSha256].every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash))
    )
      throw new Error('服务器环境摘要无效')
    validateEnvironmentDescriptor({ ...item, resources: [] })
  } else validateEnvironmentDescriptor(item)
}

export async function listServerEnvironments(
  server: string,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ServerEnvironmentListing[]> {
  const url = `${environmentServerUrl(server)}${environmentPaths.catalogWithDoubles}`
  return reads(request)
    .lists.get(url, url, async controller => {
      const catalog = await readDocument<{ protocolVersion: number; environments: ServerEnvironmentListing[] }>(
        url,
        request,
        controller,
      )
      assertServerProtocol(catalog?.protocolVersion, '服务器环境协议不兼容')
      if (!Array.isArray(catalog.environments)) throw new Error('服务器环境协议不兼容')
      if (catalog.environments.length > 256) throw new Error('服务器环境数量超过限制')
      for (const item of catalog.environments) validateListing(item)
      if (new Set(catalog.environments.map(item => item.id)).size !== catalog.environments.length)
        throw new Error('服务器环境标识重复')
      return catalog.environments
    })
    .join(signal)
}

/** Read public metadata only; no development credential or executable code is sent. */
export async function readServerEnvironmentContent(
  server: string,
  id: string,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
  digest?: string,
): Promise<ServerEnvironmentContent> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('服务器环境标识无效')
  signal?.throwIfAborted()
  const cache = reads(request)
  const base = environmentServerUrl(server)
  const url = base + environmentPaths.content(id)
  const key = digest ? `${base}|${digest}` : url
  const hit = digest && cache.content.get(key)
  if (hit) return hit
  return cache.contents
    .get(key, url, async controller => {
      const content = digest
        ? await readDocument<ServerEnvironmentContent>(url, request, controller, digest)
        : await readEnvironmentJson<ServerEnvironmentContent>(url, request, controller)
      validateEnvironmentContent(content)
      if (digest) cache.content.set(key, content)
      return content
    })
    .join(signal)
}

async function completeDescriptor(
  base: string,
  item: ServerEnvironmentListing,
  request: typeof fetch,
  signal: AbortSignal,
) {
  if ('resources' in item) return item
  const cache = reads(request)
  const key = `${base}|${item.resourcesSha256}`
  const url = base + environmentPaths.resources(item.id)
  const manifest =
    cache.manifest.get(key) ??
    (await cache.manifests
      .get(key, url, controller =>
        readDocument<ServerEnvironmentResources>(url, request, controller, item.resourcesSha256),
      )
      .join(signal))
  if (!manifest || !Array.isArray(manifest.files) || !Array.isArray(manifest.remote))
    throw new Error('服务器资源清单无效')
  const descriptor = { ...item, resources: manifest.files, remoteResources: manifest.remote }
  validateEnvironmentDescriptor(descriptor)
  cache.manifest.set(key, manifest)
  return descriptor
}

/** Resolve the server-approved display catalog. Optional media never gates queue admission. */
export async function prepareServerEnvironment(
  server: string,
  descriptor: ServerEnvironmentListing,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{
  content: ServerEnvironmentContent
  acceptance: ServerEnvironmentAcceptance
  readiness: { catalog: 'ready'; compatibility: 'compatible'; media: 'on-demand' }
}> {
  const base = environmentServerUrl(server)
  signal?.throwIfAborted()
  validateListing(descriptor)
  const cache = reads(request)
  const digest = 'contentSha256' in descriptor ? descriptor.contentSha256 : undefined
  const resources =
    'resourcesSha256' in descriptor
      ? descriptor.resourcesSha256
      : sha256Hex(JSON.stringify({ files: descriptor.resources, remote: descriptor.remoteResources ?? [] }))
  const key = JSON.stringify([
    base,
    descriptor.id,
    descriptor.environmentId,
    descriptor.environmentVersion,
    descriptor.gameplayRevision,
    descriptor.resourceRevision,
    descriptor.shieldColors,
    descriptor.runtime,
    descriptor.packages,
    resources,
  ])
  const hit = cache.display.get(key)
  const content =
    hit && (digest === hit.digest || (!digest && descriptor.environmentVersion))
      ? hit.content
      : await cache.displays
          .get(JSON.stringify([key, digest]), base, async controller => {
            const [full, raw] = await Promise.all([
              completeDescriptor(base, descriptor, request, controller),
              readServerEnvironmentContent(base, descriptor.id, request, controller, digest),
            ])
            controller.throwIfAborted()
            const display = mapDisplay(base, full, raw)
            if (digest) cache.display.set(key, { digest, content: display })
            return display
          })
          .join(signal)
  return {
    content,
    readiness: { catalog: 'ready', compatibility: 'compatible', media: 'on-demand' },
    acceptance: {
      environmentId: descriptor.id,
      ...(descriptor.rules?.mechanics?.format === 'doubles' && { doubles: true }),
      ...(descriptor.gameplayRevision && { gameplayRevision: descriptor.gameplayRevision }),
      protocolVersion: PROTOCOL_VERSION,
      resourceRevision: descriptor.resourceRevision,
      resourcesReady: true,
    },
  }
}

export function serverMediaScope(server: string, descriptor: ServerEnvironmentListing) {
  return JSON.stringify([
    environmentServerUrl(server),
    descriptor.environmentId ?? descriptor.id,
    descriptor.resourceRevision,
  ])
}

function mapDisplay(base: string, descriptor: ServerEnvironmentDescriptor, content: ServerEnvironmentContent) {
  const projects = new Map(descriptor.packages.map(pkg => [pkg.namespace, pkg.projectId]))
  const resourceKey = (project: string, id: string) => JSON.stringify([project, id])
  const remoteResources = new Map(
    descriptor.remoteResources?.map(item => [resourceKey(item.projectId, item.id), item.url]),
  )
  const files = new Map<string, string>()
  for (const item of descriptor.resources) {
    const key = resourceKey(item.projectId, item.id)
    const variant = resourceKey(item.projectId, `${item.id}/${item.variant}`)
    if (!files.has(variant)) files.set(variant, item.url)
    if (item.variant === 'default' && !files.has(key)) files.set(key, item.url)
  }
  const resourceUrl = (owner: string, reference: ResourceReference | undefined): string | undefined => {
    if (!reference) return reference
    const namespace =
      typeof reference === 'object'
        ? reference.namespace
        : owner.includes(':')
          ? owner.slice(0, owner.indexOf(':'))
          : ''
    const resourceId = typeof reference === 'object' ? reference.id : reference
    if (!namespace && typeof reference === 'string' && /^https?:\/\//.test(reference))
      return publicHttpUrl(reference).toString()
    const projectId = projects.get(namespace || 'base')
    if (!projectId) {
      if (typeof reference !== 'string') throw new Error('内容资源命名空间无效')
      // Unnamespaced core content may declare a direct HTTP resource. Never resolve against local workspace assets.
      if (!/^https?:\/\//.test(reference)) throw new Error('内容资源未在服务器目录声明')
      return publicHttpUrl(reference).toString()
    }
    const key = resourceKey(projectId, resourceId)
    const remote = remoteResources.get(key)
    if (remote) return remote
    const resource = files.get(key)
    if (!resource) throw new Error(`内容资源未在服务器目录声明：${reference}`)
    return `${base}${resource}`
  }
  const presentation = (
    item:
      | ServerEnvironmentContent['species'][number]
      | ServerEnvironmentContent['skills'][number]
      | ServerEnvironmentContent['marks'][number],
  ) => item.presentation && mapPresentationResources(item.presentation, ref => resourceUrl(item.id, ref)!)
  const displayContent: ServerEnvironmentContent = {
    ...(content.skillParameters && { skillParameters: content.skillParameters }),
    ...(content.elements && { elements: content.elements }),
    ...(content.matchupTables && { matchupTables: content.matchupTables }),
    ...(content.enhancements && { enhancements: content.enhancements }),
    ...(content.natures && { natures: content.natures }),
    ...(content.locales ? { locales: content.locales } : {}),
    species: content.species.map(item => ({
      ...item,
      presentation: presentation(item),
    })),
    skills: content.skills.map(item => ({
      ...item,
      presentation: presentation(item),
    })),
    marks: content.marks.map(item => {
      const colors = descriptor.shieldColors
      const color = colors && Object.hasOwn(colors, item.id) ? colors[item.id] : undefined
      const view = presentation(item)
      return { ...item, presentation: color ? { ...view, shieldColor: color } : view }
    }),
  }
  const name = (r: { projectId: string; id: string }) => {
    const ns = descriptor.packages.find(pkg => pkg.projectId === r.projectId)?.namespace
    return ns && ns !== 'base' ? ns + ':' + r.id : r.id
  }
  registerMediaEnvironment(displayContent, serverMediaScope(base, descriptor), [
    ...descriptor.resources.map(r => ({ ...r, id: name(r), source: base + r.url })),
    ...(descriptor.remoteResources ?? []).map(r => ({ ...r, id: name(r), source: r.url })),
  ])
  return displayContent
}
