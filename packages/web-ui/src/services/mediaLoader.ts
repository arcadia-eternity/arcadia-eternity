import { mediaRoute } from './mediaDistribution'
import { traceMediaFailure } from './diagnostics'
import { sha256Hex } from '@arcadia-eternity/const'
import { LRUCache } from 'lru-cache'
import { computed, shallowRef } from 'vue'
import { getServerContentText } from '@/i18n/serverContent'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { hasOwnedResource, readResourceBytes, ResourceSizeError, RESOURCE_MAX_BYTES } from './resourceTransport'
import { SharedReads, waitForSharedMedia } from './sharedRead'
import { inspectMedia, mediaLimits, type MediaKind } from '@arcadia-eternity/schema'
import { readSwfContainer } from './swf/assets'
import { fetchPriority, type MediaPriority } from './mediaPriority'

import {
  resolvePackageMedia,
  localMediaFiles,
  registeredMediaEnvironment,
  registerMediaEnvironment,
  type MediaCatalog,
  type MediaEnvironment,
  type MediaResource,
} from './mediaRegistry'

const newCounters = () => ({
  memoryHits: 0,
  storedHits: 0,
  storedMisses: 0,
  archiveHits: 0,
  sourceReads: 0,
  sharedReads: 0,
  readErrors: 0,
  invalidEntries: 0,
  writes: 0,
  writeErrors: 0,
  quotaErrors: 0,
})
const totals = newCounters()
const swfReads = newCounters()
function count(key: keyof typeof totals, kind?: MediaKind) {
  totals[key]++
  if (kind === 'swf') swfReads[key]++
}

// Session counters only. Never enumerate disk entries or export cache keys.
export function mediaCacheSnapshot() {
  return {
    backend: desktopCache()?.readMediaCache ? 'desktop' : canWriteMediaCache() ? 'browser' : 'none',
    writable: canWriteMediaCache(),
    memoryEntries: memory.size,
    memoryBytes: memory.calculatedSize,
    memoryLimit: memory.maxSize,
    bufferedBytes: recentWrites.calculatedSize,
    pendingReads: pending.size,
    pendingWrites: writes.size,
    totals: { ...totals },
    swf: { ...swfReads },
  }
}

const MEMORY_LIMIT = 96 * 1024 * 1024
const BULK_BUFFER_LIMIT = 1024 * 1024
const HIDDEN_MEMORY_LIMIT = 16 * 1024 * 1024
export type { MediaCatalog, MediaEnvironment, MediaResource } from './mediaRegistry'
export { registerMediaEnvironment } from './mediaRegistry'
// The package declares the roles and their defaults. Old catalogs can still resolve the same resource IDs.
const baseUi = shallowRef<Record<string, MediaResource>>({})
const baseRoles = computed(() => {
  const roles = new Map<string, string[]>()
  for (const [role, { id }] of Object.entries(baseUi.value)) roles.set(id, [...(roles.get(id) ?? []), role])
  return roles
})
let battleIndexes = new WeakMap<MediaEnvironment, Map<string, string>>()
export function setBaseBattleUi(resources: MediaResource[]) {
  battleIndexes = new WeakMap()
  baseUi.value = Object.fromEntries(
    resources.flatMap(row => (row.tags ?? []).filter(tag => tag.startsWith('battle-ui:')).map(tag => [tag, row])),
  )
}
const baseHashes = computed(
  () => new Map(Object.values(baseUi.value).map(row => [officialAssetUrl(row.source), row.sha256])),
)
function indexBattleUi(resources: MediaResource[]) {
  const battleUi = new Map<string, string>()
  const overrides = new Map<string, string>()
  for (const row of resources) {
    const defaults = baseRoles.value.get(row.id.replace(/^base:/, '')) ?? []
    const url = officialAssetUrl(row.source)
    for (const tag of defaults) battleUi.set(tag, url)
    for (const tag of row.tags ?? [])
      if (tag.startsWith('battle-ui:') && !defaults.includes(tag)) overrides.set(tag, url)
  }
  return new Map([...battleUi, ...overrides])
}
export function battleUiUrl(role: string, allowDefault = true, environment = mediaEnvironment()) {
  const tag = 'battle-ui:' + role
  let roles = battleIndexes.get(environment)
  if (!roles) {
    roles = indexBattleUi(environment.resources)
    battleIndexes.set(environment, roles)
  }
  const active = roles.get(tag)
  const fallback = allowDefault && baseUi.value[tag]
  return active ?? (fallback ? officialAssetUrl(fallback.source) : '')
}
// The battle view ships vector symbols for the base pack; only fetch custom replacements.
export function battleUiOverride(role: string) {
  const source = battleUiUrl(role, false)
  const base = baseUi.value['battle-ui:' + role]
  return base && source === officialAssetUrl(base.source) ? '' : source
}
const fallback = shallowRef<MediaEnvironment>({ scope: 'client', resources: [], hashes: new Map() })
const packCatalog = shallowRef<MediaCatalog | null>(null)
let releaseFallback: (() => void) | undefined

export function localMediaScope(
  location: (string | undefined)[],
  packages: { name: string; version: string }[] | undefined,
  resources: MediaResource[] = [],
) {
  const inventory = resources.map(row => [row.id, row.sha256 ?? row.source, row.tags])
  return JSON.stringify([...location, sha256Hex(JSON.stringify([packages, inventory]))])
}

export function setPackMedia(scope: string, resources: MediaResource[], catalog: MediaCatalog) {
  const release = registerMediaEnvironment(catalog, scope, resources, true)
  releaseFallback?.()
  releaseFallback = release
  fallback.value = registeredMediaEnvironment(catalog)
  packCatalog.value = catalog
}

export const activeMediaCatalog = () => getServerContentText() ?? packCatalog.value

export function mediaEnvironment(content: MediaCatalog | null = getServerContentText()): MediaEnvironment {
  return content ? registeredMediaEnvironment(content) : fallback.value
}

const desktopCache = () => globalThis.window?.arcadiaDesktop ?? globalThis.window?.arcadiaRemotePlay
function canWriteMediaCache() {
  try {
    return !!(desktopCache()?.writeMediaCache || globalThis.caches)
  } catch {
    return false
  }
}
const localContentUrl = /^https?:\/\/127\.0\.0\.1:\d+\/local-content\//
export const mediaDigest = (environment: MediaEnvironment, url: string) =>
  environment.hashes.get(url) ?? baseHashes.value.get(url)
export const canPersistMedia = (environment: MediaEnvironment, url: string, digest = mediaDigest(environment, url)) =>
  mediaRoute(url, digest).startsWith('remote') &&
  (!!digest || (!environment.scope.startsWith('session/') && /^https?:\/\//.test(url) && !localContentUrl.test(url)))
export const mediaCachePrefix = 'arcadia-environment-media-v1/'
const cacheName = (scope: string) => mediaCachePrefix + scope
const memory = new LRUCache<string, Uint8Array>({
  maxSize: MEMORY_LIMIT - BULK_BUFFER_LIMIT,
  sizeCalculation: bytes => bytes.byteLength,
})
type MediaContent = { bytes: Uint8Array; hash: string }
const recentWrites = new LRUCache<string, MediaContent>({
  max: 128,
  maxSize: BULK_BUFFER_LIMIT,
  sizeCalculation: content => content.bytes.byteLength,
})
// A URL without a declared hash is an alias only inside its environment revision.
const aliases = new LRUCache<string, string>({ max: 8192 })
function bufferedMedia(key: string) {
  const recent = recentWrites.get(key)
  if (recent) return recent
  for (const write of writes.values()) if (write.mediaKey === key) return write.content
}
function cachedMedia(digest: string | undefined, alias: string, bulk: boolean, maxBytes: number, kind?: MediaKind) {
  const hash = digest ?? (bulk ? aliases.peek(alias) : aliases.get(alias))
  const bytes = hash ? (bulk ? memory.peek(hash) : memory.get(hash)) : undefined
  const hit = bytes && hash ? { bytes, hash } : bufferedMedia(digest ?? alias)
  if (!hit) return
  if (hit.bytes.byteLength > maxBytes) throw new ResourceSizeError()
  if (kind) inspectOwnedMedia(kind, hit.bytes)
  if (!bytes && !bulk) remember(hit, digest ? undefined : alias)
  return hit
}
function remember(content: MediaContent, alias?: string) {
  recentWrites.delete(alias ?? content.hash)
  if (alias) aliases.set(alias, content.hash)
  if (!memory.has(content.hash)) memory.set(content.hash, content.bytes)
}
const pending = new SharedReads<
  MediaContent,
  { url: string; maxBytes: number; priority?: RequestPriority; localOnly: boolean }
>()

export const digestPrefix = 'https://arcadia-media.invalid/sha256/'
const digestUrl = (digest: string) => digestPrefix + digest
// Receipts follow the lifetime of the verified bytes, without keeping evicted media alive.
let storedKeys = new WeakMap<Uint8Array, Set<string>>()
export function trimStoredMedia(limit = HIDDEN_MEMORY_LIMIT) {
  recentWrites.clear()
  if (memory.calculatedSize <= limit) return
  for (const hash of [...memory.rkeys()]) {
    if (memory.calculatedSize <= limit) break
    const bytes = memory.peek(hash)
    if (bytes && storedKeys.has(bytes)) memory.delete(hash)
  }
}

const writes = new Map<string, { scope: string; mediaKey: string; content: MediaContent; done: Promise<void> }>()
const clearing = new Map<string, Promise<void>>()
function noteStored(bytes: Uint8Array, ...keys: string[]) {
  const known = storedKeys.get(bytes) ?? new Set<string>()
  for (const key of keys) known.add(key)
  storedKeys.set(bytes, known)
}
function validBytes(bytes: Uint8Array | null, limit: number, digest?: string): bytes is Uint8Array {
  return !!bytes?.byteLength && bytes.byteLength <= limit && (!digest || sha256Hex(bytes) === digest)
}

const inspected = new WeakMap<Uint8Array, { kind: MediaKind; mime: string }>()
function inspectOwnedMedia(kind: MediaKind, bytes: Uint8Array) {
  const cached = inspected.get(bytes)
  if (cached?.kind === kind) return cached.mime
  const mime = inspectMedia(kind, bytes)
  inspected.set(bytes, { kind, mime })
  return mime
}
type SourceReadOptions = { signal: AbortSignal; maxBytes: number; cache?: RequestCache; priority?: RequestPriority }
async function readVerifiedSource(url: string, options: SourceReadOptions, digest?: string, localOnly = false) {
  const bytes = await readResourceBytes(url, {
    ...options,
    bundledMediaDigest:
      digest && url.startsWith('arcadia-client:') && Array.from(localMediaFiles(digest)).some(file => file.url === url)
        ? digest
        : undefined,
    localOnly: localOnly && !(localContentUrl.test(url) && mediaLease(url, digest)?.()),
  })
  if (validBytes(bytes, options.maxBytes, digest)) return bytes
  // A pinned URL can have a still-fresh HTTP response from an older manifest.
  if (!localOnly && digest && options.cache === 'default') {
    options.signal.throwIfAborted()
    return readVerifiedSource(url, { ...options, cache: 'reload' }, digest)
  }
  throw new Error('资源内容与清单不一致')
}

async function matchBrowserMedia(scope: string, url: string, digest?: string, ownScope = false) {
  const scoped = { cacheName: cacheName(scope) }
  if (digest) return { response: await caches.match(digestUrl(digest), ownScope ? scoped : {}), digest }
  const response = await caches.match(url, scoped)
  const hash = response?.headers.get('x-arcadia-sha256')
  if (!hash) return { response }
  if (!/^[a-f0-9]{64}$/.test(hash)) return {}
  return { response: await caches.match(digestUrl(hash), ownScope ? scoped : {}), digest: hash }
}

async function verifiedBrowserEntry(
  url: string,
  response: Response,
  digest: string | undefined,
  options: SourceReadOptions,
  kind?: MediaKind,
) {
  try {
    const bytes = await readResourceBytes(url, options, async () => response)
    if (!validBytes(bytes, options.maxBytes, digest)) return
    if (kind) inspectOwnedMedia(kind, bytes)
    return bytes
  } catch {
    options.signal.throwIfAborted()
  }
}

async function readStoredMedia(
  scope: string,
  url: string,
  digest: string | undefined,
  options: SourceReadOptions,
  kind?: MediaKind,
) {
  const { maxBytes } = options
  try {
    const desktop = desktopCache()
    const address = digest ? digestUrl(digest) : url
    let bytes: Uint8Array | null | undefined
    if (desktop?.readMediaCache) {
      bytes = await desktop.readMediaCache(scope, address, maxBytes, url)
      if (!validBytes(bytes, maxBytes, digest)) {
        if (bytes) count('invalidEntries', kind)
        return
      }
      if (kind) inspectOwnedMedia(kind, bytes)
    } else if (globalThis.caches) {
      const cached = await matchBrowserMedia(scope, url, digest)
      if (!cached.response) return
      bytes = await verifiedBrowserEntry(url, cached.response, cached.digest, options, kind)
      if (!bytes) count('invalidEntries', kind)
      if (!bytes && cached.digest) {
        // CacheStorage.match stops at the first copy. Only a failed verification needs a scan.
        for (const name of await caches.keys()) {
          if (!name.startsWith(mediaCachePrefix)) continue
          options.signal.throwIfAborted()
          const response = await caches.match(digestUrl(cached.digest), { cacheName: name })
          if (!response) continue
          bytes = await verifiedBrowserEntry(url, response, cached.digest, options, kind)
          // Leave the requested scope without a receipt so warmMedia repairs it via the normal writer.
          if (bytes && name !== cacheName(scope)) return bytes
          if (bytes) break
        }
      }
    }
    if (bytes) {
      // Digest lookups can hit another environment or an installed desktop package.
      if (digest) noteStored(bytes, address)
      else noteStored(bytes, JSON.stringify([scope, url]))
      return bytes
    }
  } catch {
    if (!options.signal.aborted) count('readErrors', kind)
    /* A cache miss or unavailable storage falls through to the declared source. */
  }
}

async function writeStoredMedia(scope: string, url: string, pinned: boolean, { bytes, hash }: MediaContent) {
  const desktop = desktopCache()
  const address = pinned ? digestUrl(hash) : url
  if (desktop?.writeMediaCache) await desktop.writeMediaCache(scope, address, bytes)
  else {
    const cache = await caches.open(cacheName(scope))
    await cache.put(
      digestUrl(hash),
      new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'Content-Length': String(bytes.byteLength) } }),
    )
    if (!pinned) await cache.put(url, new Response(null, { headers: { 'x-arcadia-sha256': hash } }))
  }
}

// A battle request can claim an item still waiting in its environment's background sweep.
type MediaReadOptions = {
  environment?: MediaEnvironment
  signal?: AbortSignal
  maxBytes?: number
  kind?: MediaKind
  background?: boolean
  requireSave?: boolean
  verifySaved?: boolean
  storageBudget?: { full?: DOMException }
  priority?: MediaPriority
  onDownload?: () => void
}

// Movies are cosmetic: sprites and skills fall back to images while they load.
const requestPriority = (priority: MediaPriority | undefined, kind?: MediaKind) =>
  priority ? fetchPriority(priority) : kind === 'swf' ? fetchPriority('deferred') : undefined

function mediaLimit(maxBytes = RESOURCE_MAX_BYTES, kind?: MediaKind) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > RESOURCE_MAX_BYTES)
    throw new Error('资源大小限制无效')
  return kind ? Math.min(maxBytes, mediaLimits[kind]) : maxBytes
}

function mediaLease(url: string, digest?: string) {
  if (url.startsWith('blob:')) return () => hasOwnedResource(url)
  if (localContentUrl.test(url)) return () => !!digest && [...localMediaFiles(digest)].some(file => file.url === url)
}

export async function ensureMediaCached(url: string, options: MediaReadOptions, warm = false) {
  const source = resolvePackageMedia(url, options.environment ?? mediaEnvironment())
  const environment = source.environment
  url = source.url
  const digest = mediaDigest(environment, url)
  // An explicit environment download owns its pinned assets, including independently scoped skins.
  const scope = (options.requireSave && digest && options.environment?.scope) || environment.scope
  const lease = mediaLease(url, digest)
  const live = lease?.() ?? true
  const limit = mediaLimit(options.maxBytes, options.kind)
  options.signal?.throwIfAborted()
  let present: boolean | undefined
  const reset = clearing.get(scope)
  if (options.requireSave && reset) await waitForSharedMedia(reset, options.signal)
  if (canPersistMedia(environment, url, digest) && live) {
    try {
      const desktop = desktopCache()
      if (desktop?.readMediaCache) {
        const check = desktop.hasMediaCache?.(scope, digest ? digestUrl(digest) : url, limit, !!options.requireSave)
        if (check) present = await waitForSharedMedia(check, options.signal)
      } else if (globalThis.caches) {
        const { response, digest: expected } = await waitForSharedMedia(
          matchBrowserMedia(scope, url, digest, options.requireSave),
          options.signal,
        )
        const size = Number(response?.headers.get('Content-Length'))
        // Entries written before we recorded size metadata are verified through the normal reader.
        present = !!response?.ok && size > 0 && size <= limit
        if (response && options.verifySaved) {
          const signal = options.signal ?? new AbortController().signal
          present = !!(await verifiedBrowserEntry(url, response, expected, { signal, maxBytes: limit }, options.kind))
        }
      }
    } catch {
      // Unavailable storage still permits a best-effort warmup.
    }
  }
  options.signal?.throwIfAborted()
  if (lease && live && !lease()) throw new Error('本地资源已释放')
  if (present && !warm && !clearing.has(scope)) return 'cached' as const
  const failure = options.storageBudget?.full
  if (failure && !warm && canPersistMedia(environment, url, digest)) throw failure
  await warmMedia(url, { ...options, environment }, { missing: present === false, scope, warm })
}

// Returns verified bytes already held in memory, without waiting for storage or the network.
export function peekMediaBytes(url: string, kind: MediaKind, environment = mediaEnvironment()) {
  const source = resolvePackageMedia(url, environment)
  url = source.url
  environment = source.environment
  const digest = mediaDigest(environment, url)
  const lease = mediaLease(url, digest)
  if (lease && (!url.startsWith('blob:') || !lease())) return
  const alias = JSON.stringify([environment.scope, url])
  try {
    return cachedMedia(digest, alias, false, mediaLimits[kind], kind)?.bytes.slice()
  } catch {
    return
  }
}

export async function readMediaBytes(url: string, options?: MediaReadOptions) {
  return (await warmMedia(url, options)).bytes.slice()
}

export async function warmLocalMedia(url: string, options: MediaReadOptions) {
  const source = resolvePackageMedia(url, options.environment ?? mediaEnvironment())
  try {
    await acquireMediaBytes(source.url, { ...options, environment: source.environment }, 'local')
    return true
  } catch {
    options.signal?.throwIfAborted()
    return false
  }
}

export async function warmMedia(
  url: string,
  options: MediaReadOptions = {},
  storage?: { missing: boolean; scope: string; warm: boolean },
) {
  const source = resolvePackageMedia(url, options.environment ?? mediaEnvironment())
  const environment = source.environment
  url = source.url
  const declaredHash = mediaDigest(environment, url)
  const persist = canPersistMedia(environment, url, declaredHash)
  const bulk = storage && !storage.warm && persist && canWriteMediaCache()
  const mode = bulk ? 'storage' : options.background ? 'background' : 'foreground'
  let content: MediaContent
  try {
    content = await acquireMediaBytes(url, { ...options, environment }, mode)
  } catch (error) {
    if (mode === 'foreground' && options.kind && !options.signal?.aborted) traceMediaFailure(options.kind, error)
    throw error
  }
  if (!persist) return content
  const scope = storage?.scope ?? environment.scope
  const pinned = !!declaredHash
  const digest = digestUrl(content.hash)
  const key = JSON.stringify([scope, pinned ? digest : url])
  const reset = clearing.get(scope)
  if (reset) {
    if (!options.requireSave) return content
    await waitForSharedMedia(reset, options.signal)
  }
  options.signal?.throwIfAborted()
  const known = storedKeys.get(content.bytes)
  if (!options.requireSave && !storage?.missing && (known?.has(key) || (pinned && known?.has(digest)))) return content
  try {
    if (!canWriteMediaCache()) {
      if (options.requireSave) throw new Error('当前无法保存资源到本地')
      return content
    }
    let write = writes.get(key)
    if (!write) {
      if (options.storageBudget?.full) throw options.storageBudget.full
      const mediaKey = declaredHash ?? key
      const done = writeStoredMedia(scope, url, pinned, content)
        .then(() => {
          count('writes', options.kind)
          noteStored(content.bytes, key, digest)
          if (bulk && (!memory.has(content.hash) || (!pinned && aliases.peek(mediaKey) !== content.hash)))
            recentWrites.set(mediaKey, content)
        })
        .catch(error => {
          count('writeErrors', options.kind)
          if (error instanceof DOMException && error.name === 'QuotaExceededError') count('quotaErrors', options.kind)
          throw error
        })
        .finally(() => writes.delete(key))
      write = { scope, mediaKey, content, done }
      writes.set(key, write)
    }
    await waitForSharedMedia(write.done, options.signal)
  } catch (error) {
    options.signal?.throwIfAborted()
    // Background sweeps retry failed writes. Playback can still use the downloaded bytes.
    if (bulk) remember(content, pinned ? undefined : JSON.stringify([environment.scope, url]))
    if (options.storageBudget && error instanceof DOMException && error.name === 'QuotaExceededError') {
      options.storageBudget.full ??= error
      throw options.storageBudget.full
    }
    if (options.requireSave || options.background) throw error
  }
  options.signal?.throwIfAborted()
  return content
}

async function acquireMediaBytes(
  url: string,
  {
    environment = mediaEnvironment(),
    signal,
    kind,
    maxBytes = RESOURCE_MAX_BYTES,
    priority,
    onDownload,
  }: MediaReadOptions,
  mode: 'foreground' | 'background' | 'local' | 'storage',
): Promise<MediaContent> {
  signal?.throwIfAborted()
  const foreground = mode === 'foreground'
  const localOnly = mode === 'local'
  const bulk = mode === 'storage'
  maxBytes = mediaLimit(maxBytes, kind)
  const { scope } = environment
  const digest = mediaDigest(environment, url)
  const route = mediaRoute(url, digest)
  if (route === 'excluded') throw Error('当前发行版不提供此资源')
  if (digest && (route === 'bundled' || route === 'bundled-preload')) {
    const { readArchivedMedia } = await import('./mediaArchives')
    const content = await waitForSharedMedia(readArchivedMedia(digest), signal)
    signal?.throwIfAborted()
    if (content.bytes.length > maxBytes) throw new ResourceSizeError()
    if (kind) inspectOwnedMedia(kind, content.bytes)
    count('archiveHits', kind)
    return content
  }
  const alias = JSON.stringify([scope, url])
  const lease = mediaLease(url, digest)
  const live = lease?.() ?? true
  const assertLive = () => {
    if (lease && (live || url.startsWith('blob:')) && !lease()) throw new Error('本地资源已释放')
  }
  assertLive()
  if (foreground) environment.promote?.(url, priority)
  if (live) {
    try {
      const hit = cachedMedia(digest, alias, bulk, maxBytes, kind)
      if (hit) {
        count('memoryHits', kind)
        return hit
      }
    } catch (error) {
      if (digest || error instanceof ResourceSizeError) throw error
      recentWrites.delete(alias)
      aliases.delete(alias) // An unpinned URL may now serve a corrected file.
    }
  }
  // Unregistered loopback tokens must still be read through the owning server.
  const key = live ? (digest ?? alias) : JSON.stringify(['local', url, digest])
  const source = { url, maxBytes, priority: requestPriority(priority, kind), localOnly }
  const flight = pending.get(key, source, async readSignal => {
    const options = {
      signal: readSignal,
      maxBytes,
      get priority() {
        return source.priority
      },
    }
    assertLive()
    let bytes: Uint8Array | undefined
    if (!lease) {
      if (canPersistMedia(environment, url, digest)) {
        bytes = await readStoredMedia(scope, url, digest, options, kind)
        if (!readSignal.aborted) count(bytes ? 'storedHits' : 'storedMisses', kind)
      }
      if (digest && !bytes) {
        const mirrors = new Set(Array.from(localMediaFiles(digest), entry => entry.url))
        for (const local of mirrors) {
          if (local === url) continue
          readSignal.throwIfAborted()
          try {
            count('sourceReads', kind)
            bytes = await readVerifiedSource(local, options, digest, localOnly)
            break
          } catch {
            // A local capture can expire while another environment is preparing.
          }
        }
      }
    }
    readSignal.throwIfAborted()
    const cache = lease ? 'no-store' : 'default'
    if (!bytes && !lease && !localOnly && /^https?:/i.test(url)) onDownload?.()
    if (!bytes) count('sourceReads', kind)
    bytes ??= await readVerifiedSource(url, { ...options, cache }, digest, localOnly)
    readSignal.throwIfAborted()
    assertLive()
    return { bytes, hash: digest ?? sha256Hex(bytes) }
  })
  if (localOnly && !flight.source.localOnly) throw new Error('资源已在加载')
  if (flight.source !== source) count('sharedReads', kind)
  if (source.priority === 'high' || (foreground && !priority && kind === 'image')) flight.source.priority = 'high'
  let result
  try {
    result = await flight.join(signal)
  } catch (error) {
    // A larger consumer can retry a capped stream. A second mirror can recover a broken first source.
    const retryLimit = error instanceof ResourceSizeError && maxBytes > flight.source.maxBytes
    const retryMirror = digest && flight.source.url !== url
    const retryLocal = flight.source.localOnly && !localOnly
    if ((retryLimit || retryMirror || retryLocal) && !signal?.aborted && (!live || !lease || lease()))
      return acquireMediaBytes(url, { environment, signal, maxBytes, kind, priority, onDownload }, mode)
    throw error
  }
  signal?.throwIfAborted()
  assertLive()
  const { bytes } = result
  if (bytes.byteLength > maxBytes) throw new ResourceSizeError()
  if (kind) inspectOwnedMedia(kind, bytes)
  if (!bulk) remember(result, digest || !live ? undefined : alias)
  return result
}

export const mediaCacheRevision = shallowRef(0)

// A Cache handle can still accept writes after another tab deletes its name.
// Keep explicit saves and archive imports attached to the cache the user selected.
export async function withMediaCacheLock<T>(scope: string, mode: LockMode, run: () => Promise<T>): Promise<T> {
  if (desktopCache() || !globalThis.navigator?.locks) return run()
  return navigator.locks.request(cacheName(scope), { mode, ifAvailable: true }, async lock => {
    if (!lock) throw new Error('其他操作正在使用此缓存，请稍后重试')
    return run()
  })
}

export async function clearMediaCache(scope: string) {
  const current = clearing.get(scope)
  if (current) return current
  const done = (async () => {
    await Promise.allSettled([...writes.values()].filter(write => write.scope === scope).map(write => write.done))
    const desktop = desktopCache()
    if (desktop?.clearMediaCache) await desktop.clearMediaCache(scope)
    else await withMediaCacheLock(scope, 'exclusive', async () => globalThis.caches?.delete(cacheName(scope)))
    storedKeys = new WeakMap()
    recentWrites.clear()
    for (const key of aliases.keys()) if (JSON.parse(key)[0] === scope) aliases.delete(key)
    mediaCacheRevision.value++
  })().finally(() => clearing.delete(scope))
  clearing.set(scope, done)
  return done
}

export async function listBrowserMediaCaches() {
  if (desktopCache() || !globalThis.caches) throw new Error('当前无法查询资源缓存')
  const usage: { scope: string; files: number; bytes: number }[] = []
  for (const name of await caches.keys()) {
    if (!name.startsWith(mediaCachePrefix)) continue
    const scope = name.slice(mediaCachePrefix.length)
    usage.push({ scope, ...(await mediaCacheUsage(scope)) })
  }
  return usage
}

export async function mediaCacheUsage(scope: string): Promise<{ files: number; bytes: number }> {
  const desktop = desktopCache()
  if (desktop?.mediaCacheUsage) return desktop.mediaCacheUsage(scope)
  if (desktop?.readMediaCache || !globalThis.caches) throw new Error('当前无法查询资源缓存')
  const name = cacheName(scope)
  const usage = { files: 0, bytes: 0 }
  if (!(await caches.has(name))) return usage
  const cache = await caches.open(name)
  for (const request of await cache.keys()) {
    if (!request.url.startsWith(digestPrefix)) continue
    const response = await cache.match(request)
    if (!response) continue
    const length = response.headers.get('Content-Length')
    usage.bytes += length === null ? (await response.blob()).size : Number(length)
    usage.files++
  }
  return usage
}

// Editor reads may share an in-flight request, but a completed read must never hide subsequent edits.
export type DraftMediaSource = {
  scope: string
  url: string
  revision?: number
  sha256?: string
  read?: () => Promise<Uint8Array>
}
export function mediaSourceKey(source: string | DraftMediaSource) {
  return typeof source === 'string'
    ? source
    : JSON.stringify([source.scope, source.url, source.revision, source.sha256])
}
const draftReads = new SharedReads<Uint8Array>()
function acquireDraftBytes(source: DraftMediaSource, kind: MediaKind, signal: AbortSignal) {
  const { url, sha256, read } = source
  const key = kind + '/' + mediaSourceKey(source)
  return draftReads
    .get(key, url, async readSignal => {
      const maxBytes = mediaLimits[kind]
      if (!read) return readVerifiedSource(url, { signal: readSignal, maxBytes }, sha256)
      const result = await read()
      readSignal.throwIfAborted()
      if (result.length > maxBytes) throw new ResourceSizeError()
      const bytes = new Uint8Array(result)
      if (!validBytes(bytes, maxBytes, sha256)) throw new Error('资源内容与清单不一致')
      return bytes
    })
    .join(signal)
}

export type MediaSource = string | DraftMediaSource

const imageUrls = new Map<string, { url: string; users: number }>()

export async function acquireImageUrl(source: MediaSource, signal: AbortSignal) {
  if (typeof source !== 'string') {
    const blob = await loadMedia('image', source, signal)
    signal.throwIfAborted()
    const url = URL.createObjectURL(blob)
    return { url, release: () => URL.revokeObjectURL(url) }
  }
  const { hash, bytes } = await warmMedia(source, { kind: 'image', signal })
  signal.throwIfAborted()
  let image = imageUrls.get(hash)
  if (!image) {
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: inspectOwnedMedia('image', bytes) })
    image = { url: URL.createObjectURL(blob), users: 0 }
    imageUrls.set(hash, image)
  }
  image.users++
  const url = image.url
  return {
    url,
    release() {
      if (!image) return
      if (--image.users === 0) {
        imageUrls.delete(hash)
        URL.revokeObjectURL(url)
      }
      image = undefined
    },
  }
}

export async function readAnimationBytes(source: MediaSource, kind: 'swf' | 'unity', signal: AbortSignal) {
  if (typeof source === 'string') return (await readMediaBytes(source, { kind, signal, priority: 'deferred' })).buffer
  const bytes = await acquireDraftBytes(source, kind, signal)
  signal.throwIfAborted()
  inspectOwnedMedia(kind, bytes)
  return bytes.slice().buffer
}
export function loadMedia(
  kind: 'swf',
  source: MediaSource,
  signal: AbortSignal,
  priority?: MediaPriority,
): Promise<{ movie: ArrayBuffer; container: ArrayBuffer }>
export function loadMedia(
  kind: 'image' | 'audio',
  source: MediaSource,
  signal: AbortSignal,
  priority?: MediaPriority,
): Promise<Blob>
export async function loadMedia(kind: MediaKind, source: MediaSource, signal: AbortSignal, priority?: MediaPriority) {
  signal.throwIfAborted()
  const data =
    typeof source === 'string'
      ? warmMedia(source, { kind, signal, priority }).then(result => result.bytes)
      : acquireDraftBytes(source, kind, signal)
  if (kind === 'swf') {
    const [bytes, container] = await Promise.all([data, readSwfContainer(signal)])
    signal.throwIfAborted()
    inspectOwnedMedia(kind, bytes)
    return { container, movie: bytes.slice().buffer }
  }
  const bytes = await data
  signal.throwIfAborted()
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: inspectOwnedMedia(kind, bytes) })
}
