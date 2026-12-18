// Maintainer-only build. No artist exports are copied into the base pack.
// Rebuilding effects reuses only checksum-verified image/SWF bytes from the
// current shipping archive. Pass a media directory to replace those inputs.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { packTar, unpackTar } from 'modern-tar'
import { compileEffectModule } from '../dist/effect-build.js'
import { manifest, namespace, data, presentation } from '../../expedition/content/phantom/content.mjs'

const archivePath = new URL('../src/npm/shipped/expedition-phantom.tgz', import.meta.url)
const recipePath = new URL('../../expedition/standard-packages.json', import.meta.url)
const root = fileURLToPath(new URL('../../expedition/content/phantom/', import.meta.url))
const recipe = JSON.parse(await readFile(recipePath, 'utf8'))
const pin = recipe.extensions.find(p => p.namespace === namespace)
const integrity = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64')
const input = process.argv[2]
const archive = new Map()
if (!input) {
  const bytes = await readFile(archivePath)
  if (pin?.integrity !== integrity(bytes)) throw Error('Invalid phantom input archive')
  for (const { header, data } of await unpackTar(gunzipSync(bytes), { strict: true })) archive.set(header.name, data)
}
const files = new Map()
const resources = []
for (const name of [
  'icon.png',
  'portrait.png',
  'fight.swf',
  ...['11906', '11907', '11908', '11909'].map(id => 'icon-' + id + '.png'),
]) {
  const source = 'assets/' + name
  const bytes = input ? await readFile(join(input, name)) : archive.get('package/' + source)
  if (!bytes?.length) throw Error('Missing phantom media ' + name)
  files.set(source, bytes)
  resources.push({
    id: name.split('.')[0],
    kind: 'file',
    source,
    mime: name.endsWith('.swf') ? 'application/x-shockwave-flash' : 'image/png',
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
}
const effects = await compileEffectModule(join(root, 'effects'), root, manifest.name)
for (const [name, value] of Object.entries({
  'package.json': manifest,
  'dist/content.json': { data },
  'dist/presentation.json': { ...presentation, resources },
  'dist/arcadia-effects.json': effects,
}))
  files.set(name, Buffer.from(JSON.stringify(value)))
const archiveBytes = gzipSync(
  await packTar(
    [...files].map(([name, body]) => ({
      header: { name: 'package/' + name, size: body.length, mtime: new Date(0) },
      body,
    })),
  ),
  { level: 9 },
)
const update = {
  name: manifest.name,
  version: manifest.version,
  namespace,
  integrity: integrity(archiveBytes),
  resolved:
    'https://raw.githubusercontent.com/arcadia-eternity/arcadia-eternity/main/packages/pack-loader/src/npm/shipped/expedition-phantom.tgz',
}
if (pin) Object.assign(pin, update)
else recipe.extensions.push(update)
await writeFile(archivePath, archiveBytes)
await writeFile(recipePath, JSON.stringify(recipe, null, 2) + '\n')
console.log(update.name, update.version, update.integrity)
