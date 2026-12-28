import type { ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import { shallowRef, toRaw, type ShallowRef } from 'vue'
import { officialAssetUrl } from '../utils/officialAssetUrl'
import type { MediaPriority } from './mediaPriority'

export type MediaResource = {
  id: string
  source: string
  tags?: string[]
  sha256?: string
  kind?: string
  mime?: string
}
export type MediaCatalog = Pick<ServerEnvironmentContent, 'species' | 'skills' | 'marks' | 'locales'>
export type MediaEnvironment = {
  scope: string
  resources: MediaResource[]
  hashes: Map<string, string>
  promote?: (url: string, priority?: MediaPriority) => void
}
// A reactive WeakMap lets Vue retain catalog objects as dependency keys after a battle ends.
// Track the binding inside each weak entry instead. Repeated loans of the same environment have distinct bindings.
type MediaBinding = { environment: MediaEnvironment }
const environments = new WeakMap<MediaCatalog, ShallowRef<MediaBinding>>()
const localFiles = new Map<string, Set<{ url: string }>>()
let sequence = 0

export function localMediaFiles(digest: string) {
  return localFiles.get(digest) ?? []
}

function sessionBinding(): MediaBinding {
  return { environment: createMediaEnvironment('session/' + ++sequence, [], false).environment }
}

function bindMediaEnvironment(content: MediaCatalog, binding: MediaBinding) {
  const key = toRaw(content)
  let current = environments.get(key)
  if (current) current.value = binding
  else {
    current = shallowRef(binding)
    environments.set(key, current)
  }
  return current
}

export function registeredMediaEnvironment(content: MediaCatalog): MediaEnvironment {
  const current = environments.get(toRaw(content)) ?? bindMediaEnvironment(content, sessionBinding())
  return current.value.environment
}

// A derived display catalog borrows the installation's resources and cache scope.
export function linkMediaEnvironment(source: MediaCatalog, target: MediaCatalog) {
  const binding = { environment: registeredMediaEnvironment(source) }
  const current = bindMediaEnvironment(target, binding)
  return () => {
    if (current.value === binding) current.value = sessionBinding()
  }
}

export function registerMediaEnvironment(
  content: MediaCatalog,
  scope: string,
  resources: MediaResource[] = [],
  local = false,
) {
  const { environment, release } = createMediaEnvironment(scope, resources, local)
  bindMediaEnvironment(content, { environment })
  return release
}

function createMediaEnvironment(scope: string, resources: MediaResource[], local: boolean) {
  const hashes = new Map<string, string>()
  const leases: (() => void)[] = []
  for (const resource of resources) {
    if (!resource.sha256) continue
    if (!/^[a-f0-9]{64}$/.test(resource.sha256)) throw new Error('资源哈希格式无效')
    const url = officialAssetUrl(resource.source)
    if (hashes.has(url) && hashes.get(url) !== resource.sha256) throw new Error('同一资源地址声明了不同的哈希')
    hashes.set(url, resource.sha256)
  }
  const registered = new Set<string>()
  if (local)
    for (const resource of resources) {
      if (!resource.sha256) continue
      const url = officialAssetUrl(resource.source)
      if (!registered.has(url) && (resource.kind === 'file' || url !== resource.source)) {
        registered.add(url)
        const digest = resource.sha256
        const files = localFiles.get(digest) ?? new Set()
        const entry = { url }
        files.add(entry)
        localFiles.set(digest, files)
        leases.push(() => {
          files.delete(entry)
          if (!files.size) localFiles.delete(digest)
        })
      }
    }
  return {
    environment: { scope, resources, hashes },
    release() {
      for (const release of leases) release()
    },
  }
}

// Keep independently installed packages scoped even when two releases point at the same HTTP URL.
const packageSources = new Map<string, { url: string; environment: MediaEnvironment; tags?: string[] }>()
export function registerPackageMedia(scope: string, resources: MediaResource[]) {
  const { environment, release } = createMediaEnvironment(scope, resources, true)
  const urls = new Map<string, string>()
  for (const resource of resources) {
    const url = officialAssetUrl(resource.source)
    const key = resource.kind === 'file' ? url : 'arcadia-resource:remote/' + ++sequence
    packageSources.set(key, { url, environment, tags: resource.tags })
    urls.set(resource.id, key)
  }
  return {
    urls,
    release() {
      for (const key of urls.values()) packageSources.delete(key)
      release()
    },
  }
}

export function resolvePackageMedia(url: string, environment: MediaEnvironment) {
  return packageSources.get(url) ?? { url, environment }
}

export function packageMediaTags(url: string) {
  return packageSources.get(url)?.tags
}
