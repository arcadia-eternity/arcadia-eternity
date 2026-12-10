import { unpackTar } from 'modern-tar'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import {
  defaultWorkshopFetch,
  matchesWorkshopSource,
  type WorkshopInstallTarget,
} from '@arcadia-eternity/pack-loader/workshop'
import { verifyPresentationFile, type PresentationResource } from '@arcadia-eternity/schema'
import { publicHttpUrl } from '@/services/resourceTransport'
import { browserNpmArchiveUrl, browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'

export const packageLimit = 256 * 1024 * 1024
export async function fetchRegistryArchive(
  target: { project: Pick<WorkshopInstallTarget['project'], 'name' | 'source'>; version: string },
  signal: AbortSignal,
  compressedLimit = 32 * 1024 * 1024,
  registry = readPackageSources().npmRegistry,
) {
  const { name } = target.project
  const { version } = target
  const download = async (url: string, limit = 32 * 1024 * 1024) => {
    const bytes = await defaultWorkshopFetch(url, limit, signal)
    if (!bytes) throw new Error('无法获取发行文件：' + url)
    return bytes
  }
  const metadata = JSON.parse(
    new TextDecoder().decode(
      await download(
        registry + (name.startsWith('@') ? '@' + encodeURIComponent(name.slice(1)) : name) + '/' + version,
      ),
    ),
  )
  const { tarball, integrity } = metadata.dist ?? {}
  if (
    metadata.name !== name ||
    metadata.version !== version ||
    !matchesWorkshopSource(target.project, tarball, { version, npmRegistry: registry }) ||
    typeof integrity !== 'string' ||
    !integrity.startsWith('sha512-')
  )
    throw new Error('npm 发行信息无效：' + name)
  const compressed = new Uint8Array(await download(browserNpmArchiveUrl(tarball, registry), compressedLimit))
  if ((await archiveIntegrity(compressed)) !== integrity) throw new Error('npm 归档校验失败：' + name)

  const resolved = tarball.startsWith(registry)
    ? browserWorkshopLockRegistry(registry) + tarball.slice(registry.length)
    : tarball
  return { compressed, resolved }
}
export async function archiveIntegrity(bytes: Uint8Array<ArrayBuffer>) {
  const hash = crypto.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-512', bytes))
    : (await import('@noble/hashes/sha2.js')).sha512(bytes)
  return 'sha512-' + btoa(String.fromCharCode(...hash))
}

export async function unpackPackageArchive(compressed: Uint8Array<ArrayBuffer>, limit = packageLimit) {
  if (compressed.byteLength > limit) throw Error('工坊归档过大')
  let expanded = 0
  let count = 0
  const stream = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          expanded += chunk.byteLength
          if (expanded > limit) throw new Error('工坊归档过大')
          controller.enqueue(chunk)
        },
      }),
    )
  const entries = await unpackTar(stream, {
    strict: true,
    filter(header) {
      if (++count > 8192 || header.size > limit) throw new Error('工坊归档过大')
      if (header.type === 'directory') return false
      if (header.type !== 'file' || !header.name.startsWith('package/')) throw new Error('工坊归档含不支持的条目')
      validatePackagePath(header.name.slice(8))
      return true
    },
  })
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const { header, data } of entries) {
    if (!data) throw new Error('工坊归档条目缺少文件内容：' + header.name)
    files.set(header.name.slice(8), data)
  }
  if (files.size !== entries.length) throw new Error('工坊归档含重复路径')

  return files
}

export async function capturePackageResource(
  resource: PresentationResource,
  read: (path: string) => Promise<Uint8Array>,
  assets: Map<string, Blob>,
  inspect?: (mime: string, bytes: Uint8Array) => Promise<void>,
) {
  if (resource.kind === 'http') return publicHttpUrl(resource.source).href
  const bytes = await read(resource.source)
  verifyPresentationFile(resource, bytes)
  await inspect?.(resource.mime, bytes)
  const key = 'arcadia-resource:' + resource.sha256
  if (!assets.has(key)) assets.set(key, new Blob([new Uint8Array(bytes)], { type: resource.mime }))
  return key
}
