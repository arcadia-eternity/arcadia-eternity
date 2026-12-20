import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile, rename } from 'node:fs/promises'
import { relative, join, sep } from 'node:path'
import { zipSync } from 'fflate'
await rename('dist-toy/toy.html', 'dist-toy/index.html')
const files = {}
for (const entry of await readdir('dist-toy', { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue
  const file = join(entry.parentPath, entry.name)
  const key = relative('dist-toy', file).split(sep).join('/')
  if (
    !entry.isFile() ||
    /(^|\/)(?:\.|node_modules\/|src\/)/.test(key) ||
    !/\.(html|css|js|json|wasm|woff2?|png|svg|webp|jpg|mp3|ogg|bin|md|txt)$/.test(key)
  )
    throw Error('Unsupported Toy file: ' + key)
  const bytes = await readFile(file)
  const digest =
    /^(?:pack-assets|official-content|bundled-packs)\/([a-f0-9]{64})\.bin$/.exec(key)?.[1] ??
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
  'ruffle/ruffle.js',
])
  if (!files[key]) throw Error('Missing Toy file: ' + key)
const release = JSON.parse(files['official-content/release.json'])
if (!files['official-content/' + release.sha256 + '.bin']) throw Error('Missing Toy base archive')
if (/(?:href|src)=["']\//.test(files['index.html'].toString())) throw Error('Root-relative Toy asset')
if (files['index.html'].length > 1024 * 1024) throw Error('Toy entry exceeds 1 MiB')
const count = Object.keys(files).length
if (count > 2000) throw Error('Too many files for Toy')
const bytes = zipSync(files)
const output = 'expedition-toy.zip'
await writeFile(output + '.tmp', bytes)
await rename(output + '.tmp', output)
console.log(output, count + ' files', bytes.length + ' bytes')
