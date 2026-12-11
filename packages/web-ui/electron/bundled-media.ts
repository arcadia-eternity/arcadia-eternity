import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export function bundledMedia(directory: string) {
  const indexPath = join(directory, 'index.json')
  const enabled = existsSync(indexPath)
  let index: Promise<Map<string, string>> | undefined
  function sources() {
    index ??= readFile(indexPath, 'utf8').then(text => {
      const { format, sources } = JSON.parse(text)
      if (format !== 1 || !sources || typeof sources !== 'object') throw new Error('Invalid bundled media index')
      return new Map<string, string>(Object.entries(sources))
    })
    return index
  }
  async function file(digest: string, limit: number) {
    if (!enabled || !/^[a-f0-9]{64}$/.test(digest)) return
    const filename = join(directory, digest)
    const info = await stat(filename).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (info?.isFile() && info.size > 0 && info.size <= limit) return filename
  }
  async function read(digest: string, limit: number) {
    const filename = await file(digest, limit)
    if (!filename) return null
    const bytes = await readFile(filename)
    return bytes.length <= limit && createHash('sha256').update(bytes).digest('hex') === digest ? bytes : null
  }
  return {
    enabled,
    read,
    async has(digest: string, limit: number) {
      return !!(await file(digest, limit))
    },
    async readSource(url: string, limit: number) {
      const digest = enabled ? (await sources()).get(url) : undefined
      return digest ? read(digest, limit) : null
    },
  }
}
