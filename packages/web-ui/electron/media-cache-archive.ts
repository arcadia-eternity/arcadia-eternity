import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createTarDecoder, createTarPacker } from 'modern-tar'
import { inspectMedia, mediaLimits, type MediaKind } from '@arcadia-eternity/schema'
import type { desktopMediaCache } from './media-cache.ts'

type Cache = ReturnType<typeof desktopMediaCache>
const format = 'arcadia.media-cache/1'
const indexName = 'media-cache.json'
const attachmentLimits = { 'environment.json': 128 * 1024 ** 2, 'package.tgz': 64 * 1024 ** 2 } as const
export type MediaAttachmentName = keyof typeof attachmentLimits
type Attachment = { name: MediaAttachmentName; bytes: Uint8Array }
const maxFiles = 16384
const maxArchive = 8 * 1024 ** 3
const digestPattern = /^[a-f0-9]{64}$/
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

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

export async function exportMediaCache(
  cache: Pick<Cache, 'share'>,
  destination: string,
  { hashes, attachment }: { hashes?: string[]; attachment?: Attachment } = {},
) {
  if (hashes && (!Array.isArray(hashes) || hashes.length > maxFiles || hashes.some(hash => !digestPattern.test(hash))))
    throw new Error('资源哈希列表无效')
  if (attachment && (!attachment.bytes.length || attachment.bytes.length > attachmentLimits[attachment.name]))
    throw new Error('附带文件大小无效')
  const { readable, controller } = createTarPacker()
  const temporary = destination + '.' + randomUUID() + '.tmp'
  const output = createWriteStream(temporary, { flags: 'wx' })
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
  const writing = pipeline(Readable.from(readable.values()), output)
  try {
    const produce = async () => {
      await add(indexName, Buffer.from(JSON.stringify({ format, attachment: attachment?.name })))
      if (attachment) await add(attachment.name, attachment.bytes)
      for await (const { digest, bytes } of cache.share(hashes && new Set(hashes))) {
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
    await Promise.all([
      produce().catch(error => {
        controller.error(error)
        throw error
      }),
      writing,
    ])
    await rename(temporary, destination)
    return { files, bytes: total }
  } finally {
    output.destroy()
    await writing.catch(() => {})
    await rm(temporary, { force: true })
  }
}

export async function withMediaArchive<T>(
  source: string,
  use: (archive: {
    attachment: { name: MediaAttachmentName; file: string } | undefined
    sha256: string
    install: (cache: Cache) => Promise<{ files: number; bytes: number }>
  }) => Promise<T>,
): Promise<T> {
  const info = await stat(source)
  if (!info.isFile() || !info.size || info.size > maxArchive) throw new Error('缓存包大小无效')
  const staging = await mkdtemp(join(tmpdir(), 'arcadia-media-cache-'))
  const input = createReadStream(source, { end: info.size - 1 })
  const files = new Map<string, number>()
  let indexed = false
  let expected: MediaAttachmentName | undefined
  let attachment: { name: MediaAttachmentName; file: string } | undefined
  let attachmentHash: string | undefined
  try {
    const stream = Readable.toWeb(input) as unknown as ReadableStream<Uint8Array>
    for await (const { header, body } of stream.pipeThrough(createTarDecoder({ strict: true }))) {
      const { name, size, type } = header
      if (type !== 'file' || !size) throw new Error('缓存包结构无效')
      if (!indexed) {
        if (name !== indexName || size > 1024) throw new Error('请选择 Arcadia 资源归档')
        const index = JSON.parse(await new Response(body).text())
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
        const file = join(staging, expected)
        const bytes = new Uint8Array(await new Response(body).arrayBuffer())
        if (bytes.length !== size) throw new Error('缓存包附带文件不完整')
        attachmentHash = sha256(bytes)
        await writeFile(file, bytes, { flag: 'wx' })
        attachment = { name: expected, file }
        continue
      }
      if (!digestPattern.test(name) || files.has(name) || files.size >= maxFiles || size > mediaLimits.image)
        throw new Error('缓存包资源无效')
      const bytes = new Uint8Array(await new Response(body).arrayBuffer())
      if (bytes.length !== size || sha256(bytes) !== name) throw new Error('缓存包资源哈希不匹配')
      if (!supportedMedia(bytes)) throw new Error('缓存包媒体格式无效')
      files.set(name, size)
      await writeFile(join(staging, name), bytes, { flag: 'wx' })
    }
    if (!indexed || expected !== attachment?.name || (!attachment && !files.size)) throw new Error('缓存包不完整')
    return await use({
      attachment,
      sha256: sha256(Buffer.from(JSON.stringify([expected, attachmentHash, [...files.keys()].sort()]))),
      async install(cache) {
        let bytes = 0
        for (const [digest, size] of files) {
          await cache.storeShared(digest, await readFile(join(staging, digest)))
          bytes += size
        }
        return { files: files.size, bytes }
      },
    })
  } finally {
    input.destroy()
    await rm(staging, { recursive: true, force: true })
  }
}
