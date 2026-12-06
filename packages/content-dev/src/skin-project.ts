import { readFile, mkdir, lstat, realpath, writeFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { readJson } from './workspace-materials.ts'
import { tarFileMap } from './managed-sources.ts'
import { join, resolve } from 'node:path'
import { buildResource } from './lib/presentation.ts'
import { readResourceSources, type ContentSource } from './lib/content.ts'
import { withSourceLock } from './source-lock.ts'
import writeAtomic from 'write-file-atomic'
import {
  SkinPackageSchema,
  parseSkinRelease,
  SKIN_MANIFEST_MAX_BYTES as limit,
  type SkinIdentity,
  type SkinPackage,
  skinResourceIds,
  verifyPresentationFile,
  checkPresentationMedia,
} from '@arcadia-eternity/schema'
import { sha256Hex } from '@arcadia-eternity/const'

export async function readSkinSource(root: string) {
  const path = join(root, 'skins.source.json')
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > limit) throw Error('Invalid skins.source.json')
  const bytes = await readFile(path)
  return { source: JSON.parse(bytes.toString()), revision: sha256Hex(bytes) }
}
export async function saveSkinSource(root: string, source: unknown, revision: string) {
  const pack = SkinPackageSchema.parse(source)
  const text = JSON.stringify(pack, null, 2) + '\n'
  if (Buffer.byteLength(text) > limit) throw Error('Skin source exceeds 32 MiB')
  const directory = await realpath(root)
  return withSourceLock(directory, 'skins.source.json', async () => {
    if ((await readSkinSource(directory)).revision !== revision)
      throw Error('Skin source changed, reload it before saving')
    await compileSkinSource(directory, pack, await readJson(join(directory, 'package.json'), 1024 * 1024))
    await writeAtomic(join(directory, 'skins.source.json'), text)
    return sha256Hex(Buffer.from(text))
  })
}
export async function validateSkinRelease(
  archive: ReadonlyMap<string, Buffer>,
  manifest: Record<string, unknown>,
  expected?: SkinIdentity,
  allowAttached = true,
) {
  const bytes = archive.get('package/skins.json')
  if (!bytes || bytes.length > limit) throw Error('Missing or oversized skins.json')
  const pack = parseSkinRelease(JSON.parse(bytes.toString('utf8')), manifest, expected, allowAttached)
  for (const asset of pack.resources) {
    if (asset.kind !== 'file') continue
    const bytes = archive.get('package/' + asset.source)
    if (!bytes) throw Error('Missing skin asset: ' + asset.source)
    verifyPresentationFile(asset, bytes)
    await checkPresentationMedia(asset.mime, bytes)
  }
  return pack
}
export async function readStandaloneSkin(bytes: Buffer, name: string, signal: AbortSignal, version?: string) {
  const files = await tarFileMap(Readable.from([bytes]), {
    signal,
    timeoutMs: 30000,
    maxFiles: 8192,
    maxBytes: 256 * 1024 * 1024,
  })
  const file = files.get('package/package.json')
  if (!file || file.length > 1024 * 1024) throw Error('Missing skin package.json')
  const manifest = JSON.parse(file.toString('utf8'))
  const pack = await validateSkinRelease(files, manifest, { name, version }, false)
  return { pack, files }
}

export async function compileSkinProject(root: string, manifest: Record<string, unknown>, sources?: ContentSource[]) {
  const { source } = await readSkinSource(root)
  return compileSkinSource(root, SkinPackageSchema.parse(source), manifest, sources)
}

async function compileSkinSource(
  root: string,
  { skins }: SkinPackage,
  manifest: Record<string, unknown>,
  sources?: ContentSource[],
) {
  const ids = skinResourceIds(skins)
  const resources = []
  for (const source of sources ?? (await readResourceSources(root))) {
    if (source.kind !== 'resources') continue
    for (const record of source.records) if (ids.has(record.id)) resources.push(await buildResource(root, record, true))
  }
  const { name, version, license } = manifest
  resources.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const release = parseSkinRelease({ format: 'arcadia.skins.v2', name, version, license, skins, resources }, manifest)
  if (Buffer.byteLength(JSON.stringify(release)) > limit) throw Error('Skin manifest exceeds 32 MiB')
  return release
}

export async function buildSkinProject(directory: string, write: boolean) {
  const root = await realpath(directory)
  const pack = await compileSkinProject(root, await readJson(join(root, 'package.json'), 1024 * 1024))
  const json = JSON.stringify(pack)
  if (write) {
    const output = join(root, 'skins.json')
    const existing = await lstat(output).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== 'ENOENT') throw cause
    })
    if (existing && !existing.isFile()) throw Error('Invalid skins.json destination')
    await writeAtomic(output, json)
  }
  return {
    name: pack.name,
    version: pack.version,
    skins: pack.skins,
    bytes: Buffer.byteLength(json),
    sha256: sha256Hex(Buffer.from(json)),
  }
}
export async function skinCli(args: string[]) {
  const [op, dir = '.'] = args
  const root = resolve(dir)
  if (args.length > 2 || !['init', 'check', 'build'].includes(op)) throw Error('skin <init|check|build> [directory]')
  if (op === 'init') {
    await mkdir(root)
    await mkdir(join(root, 'assets'))
    await mkdir(join(root, 'data/resources'), { recursive: true })
    const pack: SkinPackage = {
      skins: [{ id: 'large', name: '放大镜', species: 'pet_xiuluosi', scale: 1.2, offset: [0, -20] }],
    }
    const manifest = {
      name: 'my-arcadia-skins',
      version: '1.0.0',
      license: 'UNLICENSED',
      arcadiaSkins: 'skins.json',
      files: ['skins.json', 'assets/**/*'],
    }
    await writeFile(join(root, 'package.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
    await writeFile(join(root, 'skins.source.json'), JSON.stringify(pack, null, 2) + '\n', { flag: 'wx' })
  }
  console.log(JSON.stringify(await buildSkinProject(root, op === 'build')))
}
