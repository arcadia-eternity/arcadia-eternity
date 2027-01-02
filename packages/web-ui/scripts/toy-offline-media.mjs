import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { buildMediaDistribution } from './media-distribution.mjs'
import { isToyAnimation, isToyMusic, toyMediaProfile } from './toy-media-profile.mjs'
import { readBundledPacks } from '@arcadia-eternity/pack-loader/browser-install'
import { inspectMedia, mediaKindForResource } from '@arcadia-eternity/schema'
import recipe from '../../expedition/standard-packages.json' with { type: 'json' }
import { releaseMedia } from '../src/features/expedition/releaseMedia.ts'
import { stageExpeditionAssets } from './expedition-assets.mjs'
import { readResourceBytes } from '../src/services/resourceTransport.ts'

// Build host needs cwebp and ffmpeg with libopus. Only missing originals require network access.
const run = promisify(execFile)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const cache = '.static-assets-cache/toy-offline-v1'
const origin = 'https://seer2-resource.yuuinih.com/'
async function download(source, sha256) {
  for (let attempt = 0; ; attempt++) {
    try {
      const bytes = await readResourceBytes(source, { timeoutMs: 30000 })
      if (hash(bytes) !== sha256) throw Error('Source hash mismatch: ' + source)
      return bytes
    } catch (error) {
      if (attempt >= 3) throw error
      await delay(1000 * 2 ** attempt)
    }
  }
}

async function cachedSource(source, sha256) {
  const file = cache + '/' + sha256
  const saved = await readFile(file).catch(() => null)
  if (saved && hash(saved) === sha256) return { file, bytes: saved }
  const bytes = await download(source, sha256)
  await writeFile(file, bytes)
  return { file, bytes }
}

export async function offlineToySdk() {
  // The official URL is mutable. Reuse only the exact SDK verified for this build.
  await mkdir(cache, { recursive: true })
  const { bytes } = await cachedSource(
    'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js',
    '7007f70d752409e770cfcc670950ace6645befbb9279dc969b4791fe8c6cca37',
  )
  return bytes
}

async function convert({ source, sha256 }) {
  if (!source.startsWith(origin)) throw Error('Unexpected expedition source: ' + source)
  const path = source.slice(origin.length)
  if (!/^(png|music|sound)\/[\w/-]+\.(png|mp3)$/.test(path)) throw Error('Unexpected media path: ' + path)
  const music = path.startsWith('music/')
  const image = path.endsWith('.png')
  const size = path.startsWith('png/pet/')
    ? 240
    : path.startsWith('png/petIcon/')
      ? 80
      : path.startsWith('png/battleBackground/')
        ? 800
        : 0
  const args = image
    ? ['-quiet', '-q', '55', ...(size ? ['-resize', String(size), '0'] : []), '-o', '-']
    : ['-ac', '1', '-c:a', 'libopus', '-b:a', music ? '40k' : '20k', '-f', 'ogg', '-']
  const output = cache + '/' + hash(JSON.stringify([sha256, args]))
  const cached = await readFile(output).catch(() => null)
  if (cached && inspectMedia(image ? 'image' : 'audio', cached)) return cached
  let file = path.startsWith('music/expedition/')
    ? '../../packs/expedition-assets/assets/audio/' + basename(path)
    : '.static-assets-cache/resource/' + path
  const original = await readFile(file).catch(() => null)
  if (!original || hash(original) !== sha256) file = (await cachedSource(source, sha256)).file
  const { stdout } = await run(
    image ? 'cwebp' : 'ffmpeg',
    image ? [file, ...args] : ['-loglevel', 'error', '-i', file, ...args],
    { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
  )
  inspectMedia(image ? 'image' : 'audio', stdout)
  await writeFile(output, stdout)
  return stdout
}

export async function offlineMedia(directory) {
  const rows = JSON.parse(await readFile('../../packs/base/dist/presentation.json', 'utf8')).resources
  for (const { files, namespace } of await readBundledPacks(recipe.extensions)) {
    const json = key => JSON.parse(new TextDecoder().decode(files.get(key)))
    rows.push(...releaseMedia(json(json('package.json').arcadia.presentation).resources, namespace))
  }
  const files = new Map()
  await stageExpeditionAssets(files, recipe.base, recipe.extensions, true)
  rows.push(...JSON.parse(files.get('expedition/assets.json')).presentation.resources)
  await mkdir(cache, { recursive: true })
  const profile = toyMediaProfile(process.env.TOY_CDN_ANIMATIONS === '1', process.env.TOY_FULL_CDN === '1')
  if (!profile.runtime.staticRenderer) {
    for (const row of rows) {
      if (row.kind !== 'http') continue
      const kind = mediaKindForResource(row)
      if (kind !== 'swf' && !row.source.startsWith(origin)) throw Error('Unexpected Toy media source: ' + row.source)
      if (kind === 'audio' && new URL(row.source).pathname.startsWith('/music/') && !isToyMusic(row.source))
        throw Error('Unexpected Toy music source: ' + row.source)
      if (kind === 'swf' && !isToyAnimation(row.source)) throw Error('Unexpected Toy animation source: ' + row.source)
    }
  }
  return buildMediaDistribution(directory, rows, profile, convert)
}
