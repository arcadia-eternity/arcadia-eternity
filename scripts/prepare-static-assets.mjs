import { officialAssetPath } from '../packages/web-ui/src/utils/officialAssetUrl.ts'
import { readResourceBytes } from '../packages/web-ui/src/services/resourceTransport.ts'
import { inspectMedia, mediaKindForMime, mediaMimeForFile, mediaLimits } from '@arcadia-eternity/schema'
import { packageMedia } from '../packages/web-ui/scripts/web-installation.mjs'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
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
        const cachedPath = path.join(cache, relative)
        try {
          let bytes
          try {
            bytes = await readFile(cachedPath)
            verifyAsset(bytes, url, hashes.get(url))
          } catch {
            bytes = await download(url)
            verifyAsset(bytes, url, hashes.get(url))
            await mkdir(path.dirname(cachedPath), { recursive: true })
            await writeFile(`${cachedPath}.tmp`, bytes)
            await rename(`${cachedPath}.tmp`, cachedPath)
          }
          const target = path.join(output, relative)
          await mkdir(path.dirname(target), { recursive: true })
          await writeFile(target, bytes)
          totalBytes += bytes.length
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
  console.log(`Official assets ready: ${urls.length} files, ${(totalBytes / 1024 / 1024).toFixed(1)} MiB`)
  return { files: urls.length, bytes: totalBytes }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length > 2) throw new Error('prepare-static-assets does not accept arguments')
  if (!process.env.ARCADIA_WEB_ENVIRONMENT_PROJECT?.trim()) await prepareStaticAssets()
}
