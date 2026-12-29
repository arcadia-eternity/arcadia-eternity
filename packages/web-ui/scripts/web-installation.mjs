import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync, gunzipSync } from 'node:zlib'
import { parseSkinRelease, verifyPresentationFile } from '@arcadia-eternity/schema'
import { archiveName, bundledArchiveKey, packAssetPath } from '../src/services/installationPaths.ts'
import { releaseMedia } from '../src/features/expedition/releaseMedia.ts'
import expedition from '../../expedition/standard-packages.json' with { type: 'json' }
import { readShippedPacks, readBundledPacks, validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { packTar, unpackTar } from 'modern-tar'
import { readEmbeddedArchives, withShippedEnvironmentProject } from '@arcadia-eternity/pack-loader/node'
import { readOfficialEnvironments } from '@arcadia-eternity/content-sdk/management-workspace'

export async function stageBundledArchives(files, toy = false) {
  const hashes = {}
  for (const { namespace, bytes } of await readEmbeddedArchives({ includeAdditional: true })) {
    const hash = createHash('sha256').update(bytes).digest('hex')
    const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
    files.set('bundled-packs/' + archiveName(hash, toy), Buffer.from(bytes))
    hashes[bundledArchiveKey(namespace, integrity)] = hash
  }
  return hashes
}

// Vite also emits worker scripts as assets. Check both shapes before the PWA inventories them.
export function assertArchiveDistribution(files, bundle) {
  const archives = new Map()
  for (const [name, bytes] of files) {
    if (!name.startsWith('bundled-packs/')) continue
    const output = bundle[name]
    if (output?.type !== 'asset' || !bytes.equals(output.source)) throw Error('Missing bundled archive: ' + name)
    archives.set(name, bytes.toString('base64'))
  }
  for (const [name, output] of Object.entries(bundle)) {
    if (!name.endsWith('.js')) continue
    const code = output.type === 'chunk' ? output.code : Buffer.from(output.source).toString()
    for (const [archive, encoded] of archives)
      if (code.includes(encoded)) throw Error('Embedded copy of ' + archive + ' in ' + name)
  }
}

/** Stage a relocatable content-only npm archive, including the package's client locales and skins. */
export async function buildWebInstallation(toy = false) {
  const repository = resolvePath(dirname(fileURLToPath(import.meta.url)), '../../..')
  const root = join(repository, 'packs/base')
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const definitions = await readOfficialEnvironments(root, specifier => {
    const packageName = specifier.slice('@arcadia-eternity/'.length).split('/')[0]
    const directory = packageName === 'data-pack-base' ? 'base' : packageName
    return join(repository, 'packs', directory, specifier.slice(packageName.length + '@arcadia-eternity/'.length))
  })
  const files = new Map()
  await withShippedEnvironmentProject(root, async project => {
    const installed = join(project, 'node_modules', pkg.name)
    const material = new Map([
      ['LICENSE', await readFile(join(root, 'LICENSE'))],
      ['dist/THIRD_PARTY_NOTICES.md', await readFile(join(root, 'dist/THIRD_PARTY_NOTICES.md'))],
    ])
    for (const entry of await readdir(installed, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const path = join(entry.parentPath, entry.name)
      material.set(relative(installed, path).split('\\').join('/'), await readFile(path))
    }
    const manifest = JSON.parse(material.get('package.json'))
    const pack = JSON.parse(material.get(manifest.arcadiaEternityPack))
    for (const group of pack.locales)
      for (const name of group.files) {
        const path = join(dirname(manifest.arcadiaEternityPack), pack.paths.localesDir, name).split('\\').join('/')
        material.set(path, await readFile(join(root, path)))
      }
    manifest.license = pkg.license
    let skinResources = []
    if (pkg.arcadiaSkins) {
      material.set(pkg.arcadiaSkins, await readFile(join(root, pkg.arcadiaSkins)))
      const skins = parseSkinRelease(JSON.parse(material.get(pkg.arcadiaSkins)), pkg)
      skinResources = skins.resources
      for (const resource of skinResources.filter(row => row.kind === 'file')) {
        validatePackagePath(resource.source)
        const bytes = await readFile(join(root, resource.source))
        verifyPresentationFile(resource, bytes)
        material.set(resource.source, bytes)
      }
      manifest.arcadiaSkins = pkg.arcadiaSkins
    }
    material.set('package.json', Buffer.from(JSON.stringify(manifest)))
    const presentation = JSON.parse(material.get(manifest.arcadia.presentation))
    for (const resource of presentation.resources.filter(row => row.kind === 'file'))
      files.set(packAssetPath(resource.sha256, toy), material.get(resource.source))
    const mediaSources = officialMediaSources([
      ...presentation.resources,
      ...skinResources,
      ...(await shippedMedia(definitions)),
    ])
    files.set('official-content/media.json', JSON.stringify(Object.fromEntries(mediaSources)))
    const archive = gzipSync(
      await packTar(
        [...material.keys()].sort().map(path => ({
          header: { type: 'file', name: 'package/' + path, size: material.get(path).length, mtime: new Date(0) },
          body: material.get(path),
        })),
      ),
    )
    const sha256 = createHash('sha256').update(archive).digest('hex')
    files.set('official-content/' + archiveName(sha256, toy), archive)
    const release = JSON.stringify({ schemaVersion: 1, version: pkg.version, sha256, ...definitions })
    files.set('official-content/release.json', release)
  })
  return { files, mediaTargets: [], dispose() {} }
}

async function shippedMedia(release) {
  const random = release?.environments?.find(doc => doc.id === 'random-battle')
  const packs = random && Object.keys(random.packages).length > 1 ? await readShippedPacks(random.packages) : []
  const extra = expedition.extensions.filter(pin => !packs.some(p => p.integrity === pin.integrity))
  const all = [...packs, ...(await readBundledPacks(extra))]
  return all.flatMap(({ files, namespace, integrity }) => {
    const json = path => JSON.parse(new TextDecoder().decode(files.get(path)))
    const rows = json(json('package.json').arcadia.presentation).resources
    return extra.some(p => p.integrity === integrity) ? releaseMedia(rows, namespace) : rows
  })
}

export async function packageMedia(archive, release) {
  const entries = await unpackTar(gunzipSync(archive))
  const files = new Map(entries.map(entry => [entry.header.name, entry.data]))
  const json = path => JSON.parse(new TextDecoder().decode(files.get('package/' + path)))
  const pkg = json('package.json')
  return [
    ...json(pkg.arcadia.presentation).resources,
    ...(pkg.arcadiaSkins ? json(pkg.arcadiaSkins).resources : []),
    ...(await shippedMedia(release)),
  ]
}

export function officialMediaSources(resources) {
  const sources = new Map()
  for (const row of resources) {
    if (row.kind !== 'http') continue
    if (!/^[a-f0-9]{64}$/.test(row.sha256)) throw new Error(`Missing official asset hash: ${row.source}`)
    if (sources.has(row.source) && sources.get(row.source) !== row.sha256)
      throw new Error(`Conflicting official asset hashes: ${row.source}`)
    sources.set(row.source, row.sha256)
  }
  return sources
}
