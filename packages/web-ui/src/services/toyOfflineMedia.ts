import { sha256Hex } from '@arcadia-eternity/const'
import { unzipSync } from 'fflate'
import { readResourceBytes } from './resourceTransport'

let index: Promise<Record<string, string>> | undefined
const archives = new Map<string, Promise<Record<string, Uint8Array>>>()

async function verified(name: string, digest: string) {
  const url = new URL(import.meta.env.BASE_URL + 'offline/' + name, document.baseURI)
  const bytes = await readResourceBytes(url.href, { maxBytes: 4 * 1024 * 1024, cache: 'default' })
  if (sha256Hex(bytes) !== digest) throw Error('离线资源校验失败')
  return bytes
}

// The source digest identifies a rendition. Never persist converted bytes under the original digest.
export async function offlineMedia(source: string) {
  index ??= verified('index.json', import.meta.env.VITE_TOY_OFFLINE_INDEX)
    .then(bytes => JSON.parse(new TextDecoder().decode(bytes)))
    .catch(error => {
      index = undefined
      throw error
    })
  const archive = (await index)[source]
  if (!archive) throw Error('离线资源缺失')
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
  const bytes = (await files)[source]
  if (!bytes) throw Error('离线资源缺失')
  return { bytes, hash: sha256Hex(bytes) }
}
