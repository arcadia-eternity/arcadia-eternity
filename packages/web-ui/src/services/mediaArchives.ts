import { sha256Hex } from '@arcadia-eternity/const'
import { archiveUrl, distribution } from './mediaDistribution'
import { unzipSync } from 'fflate'
import { readResourceBytes } from './resourceTransport'

let index: Promise<Record<string, string>> | undefined
const archives = new Map<string, Promise<Record<string, Uint8Array>>>()

async function verified(name: string, digest: string, cache: RequestCache = 'default'): Promise<Uint8Array> {
  const bytes = await readResourceBytes(archiveUrl(name), { maxBytes: 4 * 1024 * 1024, cache })
  if (sha256Hex(bytes) === digest) return bytes
  // Unlike content-addressed chunks, the index may still be fresh from another release.
  if (name === 'index.json' && cache === 'default') return verified(name, digest, 'reload')
  throw Error('归档资源校验失败')
}

function readIndex() {
  if (!distribution.indexDigest) throw Error('缺少资源包索引')
  index ??= verified('index.json', distribution.indexDigest)
    .then(bytes => JSON.parse(new TextDecoder().decode(bytes)).entries)
    .catch(error => {
      index = undefined
      throw error
    })
  return index
}

function readArchive(archive: string) {
  let files = archives.get(archive)
  if (!files) {
    files = verified(archive + '.bin', archive)
      .then(bytes => unzipSync(bytes))
      .catch(error => {
        archives.delete(archive)
        throw error
      })
    archives.set(archive, files)
  }
  return files
}

export async function preloadArchive(archive: string) {
  await readIndex()
  const cached = archives.has(archive)
  await readArchive(archive)
  return cached ? ('cached' as const) : undefined
}

// The source digest identifies a rendition. Never persist converted bytes under the original digest.
export async function readArchivedMedia(source: string) {
  const archive = (await readIndex())[source]
  if (!archive) throw Error('归档资源缺失')
  const bytes = (await readArchive(archive))[source]
  if (!bytes) throw Error('归档资源缺失')
  return { bytes, hash: sha256Hex(bytes) }
}
