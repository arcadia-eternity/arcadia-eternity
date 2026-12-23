import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { zipSync } from 'fflate'
import { readBundledPacks } from '@arcadia-eternity/pack-loader/browser-install'
import { inspectMedia } from '@arcadia-eternity/schema'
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

export function offlineToySdk() {
  return download(
    'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js',
    'a76a555c03c42c52b4527e1a45751c1fd7738185e2034c361309d23de2662f4e',
  )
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
  if (!original || hash(original) !== sha256) {
    const saved = await readFile(cache + '/' + sha256).catch(() => null)
    const bytes = saved && hash(saved) === sha256 ? saved : await download(source, sha256)
    file = cache + '/' + sha256
    if (bytes !== saved) await writeFile(file, bytes)
  }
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
  const inputs = new Map()
  for (const row of rows) {
    if (row.kind !== 'http' || row.source.endsWith('.swf')) continue
    if (!/^[a-f0-9]{64}$/.test(row.sha256)) throw Error('Missing digest: ' + row.source)
    inputs.set(row.sha256, row)
  }
  await mkdir(cache, { recursive: true })
  await mkdir(directory, { recursive: true })
  const items = [...inputs.values()].sort((a, b) => a.source.localeCompare(b.source))
  const entries = new Map()
  let cursor = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (cursor < items.length) {
        const row = items[cursor++]
        entries.set(row.sha256, await convert(row))
      }
    }),
  )
  const index = {}
  for (const category of ['music', 'audio', 'images']) {
    const group = items.filter(
      ({ source }) =>
        (source.includes('/music/') ? 'music' : source.endsWith('.png') ? 'images' : 'audio') === category,
    )
    let chunk = {},
      size = 0
    async function flush() {
      const bytes = zipSync(chunk, { level: 0, mtime: new Date(2000, 0, 1) })
      if (bytes.length > 4 * 1024 * 1024) throw Error('Offline media chunk exceeds runtime limit')
      const digest = hash(bytes)
      await writeFile(directory + '/' + digest + '.bin', bytes)
      for (const key of Object.keys(chunk)) index[key] = digest
      chunk = {}
      size = 0
    }
    for (const { sha256 } of group) {
      const bytes = entries.get(sha256)
      if (size && size + bytes.length > 1800000) await flush()
      chunk[sha256] = bytes
      size += bytes.length
    }
    if (size) await flush()
  }
  const manifest = JSON.stringify(index)
  await writeFile(directory + '/index.json', manifest)
  console.log('Offline media:', items.length, 'files')
  return hash(manifest)
}
