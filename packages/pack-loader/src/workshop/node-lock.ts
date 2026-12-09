import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { WorkshopGraphPackage } from './client'

/** Packages pinned by a recipe lockfile; an environment without one resolves its ranges at apply time. */
export async function readWorkshopLockGraph(directory: string): Promise<WorkshopGraphPackage[]> {
  let lock: unknown
  try {
    lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const packages = (lock as { packages?: Record<string, { version?: unknown; resolved?: unknown }> }).packages ?? {}
  return Object.entries(packages).flatMap(([location, entry]) => {
    const name = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(location)?.[1]
    return name && typeof entry.version === 'string'
      ? [{ name, version: entry.version, ...(typeof entry.resolved === 'string' && { resolved: entry.resolved }) }]
      : []
  })
}
