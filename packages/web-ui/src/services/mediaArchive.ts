import { createTarDecoder, createTarPacker } from 'modern-tar'
import { sha256Hex } from '@arcadia-eternity/const'
import { inspectMedia, mediaLimits, type MediaKind } from '@arcadia-eternity/schema'

const format = 'arcadia.media-cache/1'
const indexName = 'media-cache.json'
const attachmentLimits = { 'environment.json': 128 * 1024 ** 2, 'package.tgz': 64 * 1024 ** 2 } as const
export type MediaAttachmentName = keyof typeof attachmentLimits
type Attachment = { name: MediaAttachmentName; bytes: Uint8Array }
const maxFiles = 16384
const maxArchive = 8 * 1024 ** 3
const digestPattern = /^[a-f0-9]{64}$/
const encoder = new TextEncoder()

function supportedMedia(bytes: Uint8Array) {
  return (Object.keys(mediaLimits) as MediaKind[]).some(kind => {
    if (bytes.length > mediaLimits[kind]) return false
    try {
      inspectMedia(kind, bytes)
      return true
    } catch {
      return false
    }
  })
}

export async function writeMediaArchive<Result>(
  share: (hashes?: Set<string>) => AsyncIterable<{ digest: string; bytes: Uint8Array }>,
  write: (stream: ReadableStream<Uint8Array>) => Promise<Result>,
  { hashes, attachment }: { hashes?: string[]; attachment?: Attachment } = {},
) {
  if (hashes && (!Array.isArray(hashes) || hashes.length > maxFiles || hashes.some(hash => !digestPattern.test(hash))))
    throw new Error('资源哈希列表无效')
  if (attachment && (!attachment.bytes.length || attachment.bytes.length > attachmentLimits[attachment.name]))
    throw new Error('附带文件大小无效')
  const { readable, controller } = createTarPacker()
  let files = 0
  let total = 0
  async function add(name: string, bytes: Uint8Array) {
    const writer = controller.add({ name, size: bytes.length, mtime: new Date(0) }).getWriter()
    try {
      await writer.write(bytes)
      await writer.close()
    } finally {
      writer.releaseLock()
    }
  }
  async function produce() {
    await add(indexName, encoder.encode(JSON.stringify({ format, attachment: attachment?.name })))
    if (attachment) await add(attachment.name, attachment.bytes)
    for await (const { digest, bytes } of share(hashes && new Set(hashes))) {
      if (!supportedMedia(bytes)) continue
      total += bytes.length
      files++
      if (files > maxFiles || total + (attachment?.bytes.length ?? 0) > maxArchive - 32 * 1024 ** 2)
        throw new Error('缓存包超过大小限制')
      await add(digest, bytes)
    }
    if (!files && !attachment) throw new Error('没有可导出的缓存资源')
    controller.finalize()
  }
  const [result] = await Promise.all([
    write(readable),
    produce().catch(error => {
      controller.error(error)
      throw error
    }),
  ])
  return { result, files, bytes: total }
}

export async function readMediaArchive(
  stream: ReadableStream<Uint8Array>,
  length: number,
  store?: (digest: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
) {
  if (!length || length > maxArchive) throw new Error('缓存包大小无效')
  const files = new Set<string>()
  let indexed = false
  let expected: MediaAttachmentName | undefined
  let attachment: Attachment | undefined
  let total = 0
  for await (const { header, body } of stream.pipeThrough(createTarDecoder({ strict: true }))) {
    const { name, size, type } = header
    if (type !== 'file' || !size) throw new Error('缓存包结构无效')
    if (!indexed) {
      if (name !== indexName || size > 1024) throw new Error('请选择 Arcadia 资源归档')
      const index = await new Response(body).json()
      if (
        index?.format !== format ||
        (index.attachment !== undefined &&
          (typeof index.attachment !== 'string' || !Object.hasOwn(attachmentLimits, index.attachment)))
      )
        throw new Error('缓存包索引无效')
      expected = index.attachment
      indexed = true
      continue
    }
    if (expected && !attachment) {
      if (name !== expected || size > attachmentLimits[expected]) throw new Error('缓存包附带文件无效')
      const bytes = new Uint8Array(await new Response(body).arrayBuffer())
      if (bytes.length !== size) throw new Error('缓存包附带文件不完整')
      attachment = { name: expected, bytes }
      continue
    }
    if (!digestPattern.test(name) || files.has(name) || files.size >= maxFiles || size > mediaLimits.image)
      throw new Error('缓存包资源无效')
    const bytes = new Uint8Array(await new Response(body).arrayBuffer())
    if (bytes.length !== size || sha256Hex(bytes) !== name) throw new Error('缓存包资源哈希不匹配')
    if (!supportedMedia(bytes)) throw new Error('缓存包媒体格式无效')
    files.add(name)
    total += size
    await store?.(name, bytes)
  }
  if (!indexed || expected !== attachment?.name || (!attachment && !files.size)) throw new Error('缓存包不完整')
  const receipt = [expected, attachment && sha256Hex(attachment.bytes), [...files].sort()]
  return { attachment, files, bytes: total, sha256: sha256Hex(encoder.encode(JSON.stringify(receipt))) }
}
