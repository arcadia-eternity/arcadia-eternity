import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { readMediaArchive, writeMediaArchive, type MediaAttachmentName } from '../src/services/mediaArchive.ts'
import type { desktopMediaCache } from './media-cache.ts'

export type { MediaAttachmentName }
type Cache = ReturnType<typeof desktopMediaCache>

export async function exportMediaCache(
  cache: Pick<Cache, 'share'>,
  destination: string,
  options: Parameters<typeof writeMediaArchive>[2] = {},
) {
  const temporary = destination + '.' + randomUUID() + '.tmp'
  try {
    const { files, bytes } = await writeMediaArchive(
      hashes => cache.share(hashes),
      stream => pipeline(Readable.from(stream.values()), createWriteStream(temporary, { flags: 'wx' })),
      options,
    )
    await rename(temporary, destination)
    return { files, bytes }
  } finally {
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
  if (!info.isFile() || !info.size) throw new Error('缓存包大小无效')
  const staging = await mkdtemp(join(tmpdir(), 'arcadia-media-cache-'))
  const input = createReadStream(source, { end: info.size - 1 })
  try {
    const stream = Readable.toWeb(input) as unknown as ReadableStream<Uint8Array>
    const archive = await readMediaArchive(stream, info.size, (name, bytes) =>
      writeFile(join(staging, name), bytes, { flag: 'wx' }),
    )
    const attachment = archive.attachment && {
      name: archive.attachment.name,
      file: join(staging, archive.attachment.name),
    }
    if (attachment && archive.attachment) await writeFile(attachment.file, archive.attachment.bytes, { flag: 'wx' })
    return await use({
      attachment,
      sha256: archive.sha256,
      async install(cache) {
        for (const digest of archive.files) await cache.storeShared(digest, await readFile(join(staging, digest)))
        return { files: archive.files.size, bytes: archive.bytes }
      },
    })
  } finally {
    input.destroy()
    await rm(staging, { recursive: true, force: true })
  }
}
