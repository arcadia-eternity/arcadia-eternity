import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

import { mediaLimits } from '@arcadia-eternity/schema'

const maxBytes = mediaLimits.image
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const digestPrefix = 'https://arcadia-media.invalid/sha256/'
const digestAddress = /^https:\/\/arcadia-media\.invalid\/sha256\/([a-f0-9]{64})$/
const digestPattern = /^[a-f0-9]{64}$/
const legacyMovie = /^https:\/\/seer2-pet-resource\.yuuinih\.com\/public\/fight\/([1-9]\d*)\.swf$/

export function desktopMediaCache(
  userData: string,
  installedMedia: (digest: string, limit: number) => Promise<Uint8Array | null> = async () => null,
  hasInstalledMedia: (digest: string, limit: number) => Promise<boolean> = async () => false,
  bundledSource: (url: string, limit: number) => Promise<Uint8Array | null> = async () => null,
  officialSources?: Promise<ReadonlyMap<string, string>>,
) {
  const mediaRoot = path.join(userData, 'media')
  const sharedRoot = path.join(userData, 'shared-media')
  function directory(scope: unknown) {
    if (typeof scope !== 'string' || !scope || scope.length > 8192) throw new Error('环境缓存标识无效')
    return path.join(mediaRoot, hash(scope))
  }
  function file(scope: unknown, url: unknown) {
    if (typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//.test(url)) throw new Error('缓存资源地址无效')
    return path.join(directory(scope), hash(url))
  }
  function validateLimit(limit: unknown): asserts limit is number {
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > maxBytes)
      throw new Error('缓存资源大小无效')
  }
  async function fits(target: string, limit: number) {
    try {
      const stat = await fs.stat(target)
      return stat.isFile() && stat.size > 0 && stat.size <= limit
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }
  async function readFile(target: string, limit: number) {
    if (!(await fits(target, limit))) return null
    return fs.readFile(target).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })
  }
  async function entries(directory: string) {
    return fs.readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
  }
  async function* candidates(scope: unknown, url: string, shared: boolean) {
    const target = file(scope, url)
    yield target
    if (!shared) return
    yield path.join(sharedRoot, digestAddress.exec(url)![1]!)
    const dir = path.dirname(target)
    for (const entry of await entries(mediaRoot)) {
      if (entry.isDirectory() && entry.name !== path.basename(dir))
        yield path.join(mediaRoot, entry.name, path.basename(target))
    }
  }
  async function write(scope: unknown, url: string, bytes: unknown) {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxBytes) throw new Error('缓存资源大小无效')
    const digest = digestAddress.exec(url)?.[1]
    if (digest && hash(bytes) !== digest) throw new Error('缓存资源哈希不匹配')
    const target = file(scope, url)
    await fs.mkdir(path.dirname(target), { recursive: true })
    const temporary = target + '.' + randomUUID()
    try {
      await fs.writeFile(temporary, bytes, { flag: 'wx' })
      if (!digest) {
        const contentFile = file(scope, digestPrefix + hash(bytes))
        const link = temporary + '.link'
        try {
          await fs.link(temporary, link)
          await fs.rename(link, contentFile)
        } finally {
          await fs.rm(link, { force: true })
        }
      }
      await fs.rename(temporary, target)
    } finally {
      await fs.rm(temporary, { force: true })
    }
  }
  const legacyDirectory = path.join(userData, 'pets')
  // Older desktop versions stored only a numeric filename. Index these bytes once for new package or CDN URLs.
  let legacyIndex: Promise<Map<string, string>> | undefined
  async function indexLegacyMovies() {
    const movies = new Map<string, string>()
    const entries = await fs.readdir(legacyDirectory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    for (const entry of entries) {
      if (!entry.isFile() || !/^[1-9]\d*\.swf$/.test(entry.name)) continue
      const filename = path.join(legacyDirectory, entry.name)
      const bytes = await readFile(filename, mediaLimits.swf)
      if (bytes) movies.set(hash(bytes), filename)
    }
    return movies
  }
  async function readCached(scope: unknown, url: string, limit: number) {
    validateLimit(limit)
    const digest = digestAddress.exec(url)?.[1]
    for await (const target of candidates(scope, url, !!digest)) {
      const bytes = await readFile(target, limit)
      if (bytes && (!digest || hash(bytes) === digest)) return bytes
    }
    return null
  }
  async function officialAddress(url: string) {
    const digest = (await officialSources)?.get(url)
    if (digest && digestPattern.test(digest)) return digestPrefix + digest
  }
  return {
    async *share(hashes?: ReadonlySet<string>) {
      if (hashes) {
        for (const digest of hashes) {
          const bytes = await readCached('share', digestPrefix + digest, maxBytes)
          if (bytes) yield { digest, bytes }
        }
        return
      }
      const known = new Set<string>()
      for (const item of await entries(sharedRoot)) {
        if (!item.isFile() || !digestPattern.test(item.name)) continue
        const bytes = await readFile(path.join(sharedRoot, item.name), maxBytes)
        if (!bytes || hash(bytes) !== item.name) continue
        known.add(item.name)
        yield { digest: item.name, bytes }
      }
      for (const scope of await entries(mediaRoot)) {
        if (!scope.isDirectory() || !digestPattern.test(scope.name)) continue
        const directory = path.join(mediaRoot, scope.name)
        for (const item of await entries(directory)) {
          if (!item.isFile() || !digestPattern.test(item.name)) continue
          const bytes = await readFile(path.join(directory, item.name), maxBytes)
          if (!bytes) continue
          const digest = hash(bytes)
          if (known.has(digest) || item.name !== hash(digestPrefix + digest)) continue
          known.add(digest)
          yield { digest, bytes }
        }
      }
    },
    async storeShared(digest: string, bytes: Uint8Array) {
      if (!digestPattern.test(digest) || !bytes.length || bytes.length > maxBytes || hash(bytes) !== digest)
        throw new Error('缓存资源哈希不匹配')
      await fs.mkdir(sharedRoot, { recursive: true })
      const target = path.join(sharedRoot, digest)
      const existing = await readFile(target, maxBytes)
      if (existing && hash(existing) === digest) return
      const temporary = target + '.' + randomUUID()
      try {
        await fs.writeFile(temporary, bytes, { flag: 'wx' })
        await fs.rename(temporary, target)
      } finally {
        await fs.rm(temporary, { force: true })
      }
    },
    async has(scope: unknown, url: string, limit: unknown, ownScope = false) {
      validateLimit(limit)
      const digest = digestAddress.exec(url)?.[1]
      // A manual download promises an independent, usable copy in this scope.
      if (ownScope && digest) {
        const bytes = await readFile(file(scope, url), limit)
        return !!bytes && hash(bytes) === digest
      }
      const shared = !!digest && !ownScope
      for await (const target of candidates(scope, url, shared)) if (await fits(target, limit)) return true
      if (shared) return hasInstalledMedia(digest, limit)
      if (!ownScope) {
        const address = await officialAddress(url)
        if (address) {
          for await (const target of candidates(scope, address, true)) if (await fits(target, limit)) return true
        }
      }
      return false
    },
    async read(scope: unknown, url: string, limit: unknown, originalUrl = url) {
      validateLimit(limit)
      const digest = digestAddress.exec(url)?.[1]
      const cached = await readCached(scope, url, limit)
      if (cached) return cached
      if (digest) {
        const installed = await installedMedia(digest, limit)
        if (installed && installed.length <= limit && hash(installed) === digest) return installed
      } else {
        const bundled = await bundledSource(url, limit)
        if (bundled) return bundled
        const address = await officialAddress(url)
        if (address) {
          const imported = await readCached(scope, address, limit)
          if (imported) return imported
        }
      }
      const legacy = (digest || originalUrl === url) && legacyMovie.exec(originalUrl)
      const migrate = async (source: string) => {
        const bytes = await readFile(source, limit)
        if (!bytes || (digest && hash(bytes) !== digest)) return null
        await write(scope, url, bytes)
        await fs.rm(source, { force: true })
        return bytes
      }
      if (legacy) {
        const bytes = await migrate(path.join(legacyDirectory, legacy[1] + '.swf'))
        if (bytes) return bytes
      }
      if (digest) {
        legacyIndex ??= indexLegacyMovies().catch(error => {
          legacyIndex = undefined
          throw error
        })
        const candidate = (await legacyIndex).get(digest)
        if (candidate) return migrate(candidate)
      }
      return null
    },
    async usage(scope: unknown) {
      const dir = directory(scope)
      const entries = await fs.readdir(dir).catch(error => {
        if (error.code === 'ENOENT') return []
        throw error
      })
      const seen = new Set<string>()
      let bytes = 0
      for (const name of entries) {
        if (!/^[a-f0-9]{64}$/.test(name)) continue
        const stat = await fs.stat(path.join(dir, name), { bigint: true }).catch(error => {
          if (error.code !== 'ENOENT') throw error
        })
        if (!stat?.isFile()) continue
        // A mutable URL and its digest can be hard links to the same payload.
        const id = stat.ino ? stat.dev + '/' + stat.ino : name
        if (seen.has(id)) continue
        seen.add(id)
        bytes += Number(stat.size)
      }
      return { files: seen.size, bytes }
    },
    write,
    clear: (scope: unknown) => fs.rm(directory(scope), { recursive: true, force: true }),
  }
}
