import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { zipSync } from 'fflate'
import { mediaKindForResource } from '@arcadia-eternity/schema'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

const settings = z
  .object({
    delivery: z.enum(['remote', 'bundled', 'excluded']),
    preload: z.boolean(),
    group: z.string().min(1).optional(),
  })
  .strict()
const match = z
  .object({
    id: z.string().min(1).optional(),
    kind: z.enum(['image', 'audio', 'swf', 'unity']).optional(),
    pathPrefix: z.string().startsWith('/').optional(),
  })
  .strict()
const profileSchema = z
  .object({
    defaults: settings,
    rules: z.array(settings.partial().extend({ match })).default([]),
    runtime: z
      .object({
        unlisted: z.enum(['excluded', 'remote', 'remote-preload']).optional(),
        staticRenderer: z.boolean().optional(),
        workers: z.number().int().positive().optional(),
        autoRetry: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

// Resolve each axis independently. Later matching rules override only the fields they specify.
function policy(row, profile) {
  const kind = mediaKindForResource(row)
  const path = new URL(row.source).pathname
  const selected = { ...profile.defaults }
  for (const { match, ...changes } of profile.rules) {
    if (match.kind && match.kind !== kind) continue
    if (match.pathPrefix && !path.startsWith(match.pathPrefix)) continue
    if (match.id && match.id !== row.id) continue
    Object.assign(selected, changes)
  }
  return selected
}

export async function buildMediaDistribution(directory, rows, config, encode) {
  const profile = profileSchema.parse(config)
  const groups = new Map()
  const routes = {}
  for (const row of rows) {
    if (row.kind !== 'http') continue
    const { sha256, source } = row
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error('Missing digest: ' + source)
    const { delivery, preload, group = 'media' } = policy(row, profile)
    const route = delivery === 'excluded' ? 'excluded' : delivery + (preload ? '-preload' : '')
    if (routes[sha256]) {
      if (routes[sha256] !== route) throw Error('Conflicting media policies: ' + source)
      continue
    }
    routes[sha256] = route
    if (delivery !== 'bundled') continue
    const key = JSON.stringify([group, preload])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  await mkdir(directory, { recursive: true })
  const index = {}
  const preloadArchives = []
  for (const items of groups.values()) {
    items.sort((a, b) => a.source.localeCompare(b.source))
    const entries = new Map()
    let cursor = 0
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (cursor < items.length) {
          const row = items[cursor++]
          entries.set(row.sha256, await encode(row))
        }
      }),
    )
    let chunk = {},
      size = 0
    async function flush() {
      const bytes = zipSync(chunk, { level: 0, mtime: new Date(2000, 0, 1) })
      if (bytes.length > 4 * 1024 * 1024) throw Error('Media chunk exceeds runtime limit')
      const digest = hash(bytes)
      await writeFile(directory + '/' + digest + '.bin', bytes)
      for (const key of Object.keys(chunk)) index[key] = digest
      if (routes[items[0].sha256] === 'bundled-preload') preloadArchives.push(digest)
      chunk = {}
      size = 0
    }
    for (const { sha256 } of items) {
      const bytes = entries.get(sha256)
      if (size && size + bytes.length > 1800000) await flush()
      chunk[sha256] = bytes
      size += bytes.length
    }
    if (size) await flush()
  }
  const manifest = JSON.stringify({ entries: index, preloadArchives })
  await writeFile(directory + '/index.json', manifest)
  return { ...profile.runtime, indexDigest: hash(manifest), preloadArchives, routes }
}
