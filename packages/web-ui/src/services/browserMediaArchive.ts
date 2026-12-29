import { sha256Hex } from '@arcadia-eternity/const'
import { mediaLimits } from '@arcadia-eternity/schema'
import { readMediaArchive, writeMediaArchive } from './mediaArchive'
import { digestPrefix, mediaCachePrefix, withMediaCacheLock } from './mediaLoader'
import type { EnvironmentMediaImport } from '@/types/mediaCacheArchive'

const verified = new WeakMap<File, string>()

export function downloadTransfer(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  try {
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }
}

async function* share(hashes?: Set<string>) {
  const seen = new Set<string>()
  for (const name of await caches.keys()) {
    if (!name.startsWith(mediaCachePrefix)) continue
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      if (!request.url.startsWith(digestPrefix)) continue
      const digest = request.url.slice(digestPrefix.length)
      if (!/^[a-f0-9]{64}$/.test(digest) || seen.has(digest) || (hashes && !hashes.has(digest))) continue
      const blob = await (await cache.match(request))?.blob()
      if (!blob || blob.size > mediaLimits.image) continue
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (sha256Hex(bytes) !== digest) continue
      seen.add(digest)
      yield { digest, bytes }
    }
  }
}

export async function exportBrowserMedia(environment?: { json: Uint8Array; hashes: string[]; id: string }) {
  const { result, files, bytes } = await writeMediaArchive(
    share,
    stream => new Response(stream, { headers: { 'Content-Type': 'application/x-tar' } }).blob(),
    environment && { hashes: environment.hashes, attachment: { name: 'environment.json', bytes: environment.json } },
  )
  downloadTransfer(result, environment ? `environment-${environment.id}.tar` : 'arcadia-media-cache.tar')
  return { files, bytes }
}

export async function previewBrowserMedia(file: File) {
  const { attachment, sha256 } = await readMediaArchive(file.stream(), file.size)
  if (attachment?.name !== 'environment.json') throw Error('请选择附带环境的资源归档')
  verified.set(file, sha256)
  return { json: new TextDecoder('utf-8', { fatal: true }).decode(attachment.bytes), sha256 }
}

export async function previewPackageMedia(file: File) {
  const { attachment, sha256 } = await readMediaArchive(file.stream(), file.size)
  if (attachment?.name !== 'package.tgz') throw Error('归档中没有内容包')
  verified.set(file, sha256)
  return { bytes: new Uint8Array(attachment.bytes), media: { file, sha256 } }
}

class PartialMediaImportError extends Error {}

export function browserMediaImportWarning(error: unknown) {
  return error instanceof PartialMediaImportError ? error.message : '缓存资源未完整写入。请检查浏览器存储空间。'
}

export async function importBrowserMedia(input: File | EnvironmentMediaImport) {
  const file = 'file' in input ? input.file : input
  if ('file' in input) {
    if (!input.sha256 || verified.get(file) !== input.sha256) throw Error('请重新选择环境文件')
  } else {
    const { attachment } = await readMediaArchive(file.stream(), file.size)
    if (attachment)
      throw Error(attachment.name === 'environment.json' ? '请从「导入环境」打开此文件' : '请选择独立资源缓存包')
  }
  return withMediaCacheLock('shared', 'shared', () => storeSharedMedia(file))
}

async function storeSharedMedia(file: File) {
  const cache = await caches.open(mediaCachePrefix + 'shared')
  let saved = 0
  try {
    const archive = await readMediaArchive(file.stream(), file.size, async (digest, bytes) => {
      await cache.put(
        digestPrefix + digest,
        new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } }),
      )
      saved++
    })
    return { files: archive.files.size, bytes: archive.bytes }
  } catch (cause) {
    if (!saved) throw cause
    const reason = cause instanceof DOMException && cause.name === 'QuotaExceededError' ? '浏览器空间不足' : '导入中断'
    throw new PartialMediaImportError(`${reason}，共享缓存已保存 ${saved} 个资源。`, { cause })
  }
}
