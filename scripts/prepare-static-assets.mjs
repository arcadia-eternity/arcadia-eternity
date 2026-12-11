import { officialAssetPath } from '../packages/web-ui/src/utils/officialAssetUrl.ts'
import { readResourceBytes } from '../packages/web-ui/src/services/resourceTransport.ts'
import { inspectMedia, mediaKindForMime, mediaMimeForFile, mediaLimits } from '@arcadia-eternity/schema'
import { packageMedia } from '../packages/web-ui/scripts/web-installation.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
export function assetPath(url) {
  const relative = officialAssetPath(url)
  if (!relative) throw new Error(`Unsupported official asset URL: ${url}`)
  return relative
}

export async function officialAssetHashes(archive) {
  const assets = new Map()
  for (const row of await packageMedia(archive)) {
    if (row.kind !== 'http') continue
    if (!/^[a-f0-9]{64}$/.test(row.sha256)) throw new Error(`Missing official asset hash: ${row.source}`)
    if (assets.has(row.source) && assets.get(row.source) !== row.sha256)
      throw new Error(`Conflicting official asset hashes: ${row.source}`)
    assets.set(row.source, row.sha256)
  }
  return assets
}

export function verifyAsset(bytes, url, sha256) {
  if (!bytes.length) throw new Error(`Empty official asset: ${url}`)
  const mime = mediaMimeForFile(assetPath(url))
  const kind = mediaKindForMime(mime)
  if (kind && inspectMedia(kind, bytes) !== mime) throw new Error(`Official asset format mismatch: ${url}`)
  if (sha256 && createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw new Error(`Official asset hash mismatch: ${url}`)
  return { size: bytes.length }
}

async function download(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const kind = mediaKindForMime(mediaMimeForFile(assetPath(url)))
      return Buffer.from(await readResourceBytes(url, { maxBytes: kind && mediaLimits[kind], timeoutMs: 30_000 }))
    } catch (error) {
      if (attempt === 2) throw error
    }
  }
}

export async function prepareStaticAssets({
  repositoryRoot = root,
  output = path.join(repositoryRoot, 'packages/web-ui/dist/official-assets'),
  cache = path.join(repositoryRoot, 'packages/web-ui/.static-assets-cache'),
  desktop = false,
} = {}) {
  const directory = path.join(repositoryRoot, 'packages/web-ui/dist/official-content')
  const { sha256 } = JSON.parse(await readFile(path.join(directory, 'release.json'), 'utf8'))
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid web content release')
  const archive = await readFile(path.join(directory, sha256 + '.tgz'))
  if (createHash('sha256').update(archive).digest('hex') !== sha256) throw Error('Invalid web content archive')
  const hashes = await officialAssetHashes(archive)
  const urls = [...hashes.keys()]
  const errors = []
  let cursor = 0
  let completed = 0
  let totalBytes = 0
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (cursor < urls.length) {
        const url = urls[cursor++]
        const relative = assetPath(url)
        const digest = hashes.get(url)
        const cachedPath = path.join(cache, relative)
        try {
          let bytes
          try {
            bytes = await readFile(cachedPath)
            verifyAsset(bytes, url, digest)
          } catch {
            bytes = await download(url)
            verifyAsset(bytes, url, digest)
            await mkdir(path.dirname(cachedPath), { recursive: true })
            const temporary = `${cachedPath}.${randomUUID()}.tmp`
            try {
              await writeFile(temporary, bytes)
              await rename(temporary, cachedPath)
            } finally {
              await rm(temporary, { force: true })
            }
          }
          const target = path.join(output, desktop ? digest : relative)
          await mkdir(path.dirname(target), { recursive: true })
          try {
            await writeFile(target, bytes, desktop ? { flag: 'wx' } : undefined)
            totalBytes += bytes.length
          } catch (error) {
            if (!desktop || error.code !== 'EEXIST') throw error
          }
        } catch (error) {
          errors.push(`${url}: ${error.message}`)
        }
        completed++
        if (completed % 100 === 0) console.log(`Official assets: ${completed}/${urls.length}`)
      }
    }),
  )
  if (errors.length)
    throw new Error(`Official static assets are incomplete (${errors.length} failures):\n${errors.join('\n')}`)
  const files = desktop ? new Set(hashes.values()).size : urls.length
  if (desktop)
    await writeFile(path.join(output, 'index.json'), JSON.stringify({ format: 1, sources: Object.fromEntries(hashes) }))
  console.log(`Official assets ready: ${files} files, ${(totalBytes / 1024 / 1024).toFixed(1)} MiB`)
  return { files, bytes: totalBytes }
}

async function prepareDesktopAssets() {
  const dist = path.join(root, 'packages/web-ui/dist')
  const output = path.join(dist, '.official-media')
  const staging = await mkdtemp(path.join(dist, '.official-media-'))
  try {
    await prepareStaticAssets({ output: staging, desktop: true })
    await rm(output, { recursive: true, force: true })
    await rename(staging, output)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--desktop') await prepareDesktopAssets()
  else if (args.length) throw new Error('Usage: prepare-static-assets [--desktop]')
  else if (!process.env.ARCADIA_WEB_ENVIRONMENT_PROJECT?.trim()) await prepareStaticAssets()
}
