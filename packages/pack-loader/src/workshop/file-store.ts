import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registryIdPattern } from './metadata'
import type { WorkshopCache, WorkshopCacheStore } from './client'

/** Last index per registry on disk, replaced atomically. */
export function fileWorkshopCacheStore(directory: string): WorkshopCacheStore {
  const file = (registry: string) => {
    if (!registryIdPattern.test(registry)) throw new Error('WORKSHOP_REGISTRY_INVALID')
    return join(directory, registry + '.json')
  }
  return {
    async read(registry) {
      try {
        return JSON.parse(await readFile(file(registry), 'utf8')) as WorkshopCache
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return undefined
        throw error
      }
    },
    async write(registry, value) {
      const target = file(registry)
      await mkdir(directory, { recursive: true, mode: 0o700 })
      const temp = join(directory, `.${registry}.${randomUUID()}.tmp`)
      try {
        await writeFile(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 })
        await rename(temp, target)
      } catch (error) {
        await rm(temp, { force: true })
        throw error
      }
    },
  }
}
