import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile, rename } from 'node:fs/promises'
import { relative, join, sep } from 'node:path'
import { zipSync } from 'fflate'
const offline = process.argv.includes('--offline')
const dir = offline ? 'dist-toy-offline' : 'dist-toy'
await rename(join(dir, 'toy.html'), join(dir, 'index.html'))
const files = {}
for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue
  const file = join(entry.parentPath, entry.name)
  const key = relative(dir, file).split(sep).join('/')
  if (
    !entry.isFile() ||
    /(^|\/)(?:\.|node_modules\/|src\/)/.test(key) ||
    !/\.(html|css|js|json|wasm|woff2?|png|svg|webp|jpg|mp3|ogg|bin|md|txt)$/.test(key)
  )
    throw Error('Unsupported Toy file: ' + key)
  if (key.startsWith('media/') && !/^media\/(?:index\.json|[a-f0-9]{64}\.bin)$/.test(key))
    throw Error('Unsupported Toy media: ' + key)
  const bytes = await readFile(file)
  const digest =
    /^(?:pack-assets|official-content|bundled-packs|media)\/([a-f0-9]{64})\.bin$/.exec(key)?.[1] ??
    /^expedition\/assets\/([a-f0-9]{64})\//.exec(key)?.[1]
  if (digest && digest !== createHash('sha256').update(bytes).digest('hex'))
    throw Error('Invalid content-addressed Toy asset: ' + key)
  files[key] = bytes
}
for (const key of [
  'index.html',
  'official-content/release.json',
  'official-content/media.json',
  'expedition/environment.json',
  'expedition/assets.json',
  offline ? 'media/index.json' : 'ruffle/ruffle.js',
])
  if (!files[key]) throw Error('Missing Toy file: ' + key)
const release = JSON.parse(files['official-content/release.json'])
if (!files['official-content/' + release.sha256 + '.bin']) throw Error('Missing Toy base archive')
if (/(?:href|src)=["']\//.test(files['index.html'].toString())) throw Error('Root-relative Toy asset')
if (files['index.html'].length > 1024 * 1024) throw Error('Toy entry exceeds 1 MiB')
if (offline && /(?:src|href)=["']https?:/i.test(files['index.html'].toString()))
  throw Error('External Toy entry dependency')
const paths = Object.keys(files).sort()
const count = paths.length
if (count > 2000) throw Error('Too many files for Toy')
// fflate writes local DOS time, so use the same local date in every build zone.
const ordered = Object.fromEntries(paths.map(path => [path, files[path]]))
const bytes = zipSync(ordered, { mtime: new Date(2000, 0, 1) })
if (offline && bytes.length >= 50000000) throw Error('Offline Toy exceeds 50 MB: ' + bytes.length)
const output = offline ? 'expedition-toy-offline.zip' : 'expedition-toy.zip'
await writeFile(output + '.tmp', bytes)
await rename(output + '.tmp', output)
console.log(output, count + ' files', bytes.length + ' bytes')
