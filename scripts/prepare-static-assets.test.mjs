import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readContentSources } from '../packages/content-dev/src/lib/content.ts'
import { buildPresentation } from '../packages/content-dev/src/lib/presentation.ts'
import { buildWebInstallation } from '../packages/web-ui/scripts/web-installation.mjs'
import { assetPath, officialAssetHashes, verifyAsset } from './prepare-static-assets.mjs'

test('the static mirror includes the base pack’s linked battle interface resources', async () => {
  const { files } = await buildWebInstallation()
  const release = JSON.parse(files.get('official-content/release.json'))
  const hashes = await officialAssetHashes(files.get('official-content/' + release.sha256 + '.tgz'), release)
  assert.deepEqual(Object.fromEntries(hashes), JSON.parse(files.get('official-content/media.json')))
  const urls = [...hashes.keys()]
  assert.equal(new Set(urls).size, urls.length)
  for (const url of [
    'https://seer2-pet-resource.yuuinih.com/public/fight/3.swf',
    'https://seer2-resource.yuuinih.com/png/pet/3.png',
    'https://seer2-resource.yuuinih.com/png/petIcon/3.png',
    'https://seer2-resource.yuuinih.com/sound/pet/3.mp3',
    'https://seer2-resource.yuuinih.com/sound/battle/ko.mp3',
    'https://seer2-resource.yuuinih.com/png/damage/miss.png',
    'https://seer2-resource.yuuinih.com/png/damageNumber/9.png',
    'https://seer2-resource.yuuinih.com/png/petElementIcon/2.png',
  ])
    assert.ok(urls.includes(url), `${url} must be available without its CDN`)
  for (const url of urls) assert.match(assetPath(url), /^(resource|pet|seer1)\//)
  assert.ok(urls.some(url => assetPath(url) === 'seer1/swf/70.swf'))
})

test('the base pack declares each asset source once across all resource files', async () => {
  const root = fileURLToPath(new URL('../packs/base/', import.meta.url))
  const sources = await readContentSources(root)
  const declarations = new Map()
  for (const source of sources.filter(source => source.kind === 'resources')) {
    for (const { id, source: location } of source.records) {
      assert.ok(!declarations.has(location), `${id} and ${declarations.get(location)} both declare ${location}`)
      declarations.set(location, id)
    }
  }
})

test('every base pack mark has an image binding', async () => {
  const root = fileURLToPath(new URL('../packs/base/', import.meta.url))
  const sources = await readContentSources(root)
  const { bindings, resources } = await buildPresentation(root, sources, { includeLocales: false })
  const imageIds = new Set(
    resources.filter(resource => resource.mime.startsWith('image/')).map(resource => resource.id),
  )
  const marksWithImages = new Set(
    bindings
      .filter(binding => binding.target.kind === 'marks' && imageIds.has(binding.icon))
      .map(binding => binding.target.id),
  )
  const marks = sources.filter(source => source.kind === 'marks').flatMap(source => source.records)
  assert.deepEqual(
    marks.filter(mark => !marksWithImages.has(mark.id)).map(mark => mark.id),
    [],
    'Base pack marks without images',
  )
})

test('only official origins can enter the mirrored build output', () => {
  assert.equal(assetPath('https://seer2-resource.yuuinih.com/png/pet/3.png'), 'resource/png/pet/3.png')
  assert.throws(() => assetPath('https://example.com/file.png'), /Unsupported official asset URL/)
  assert.throws(
    () => assetPath('https://seer2-resource.yuuinih.com/file.png?version=2'),
    /Unsupported official asset URL/,
  )
})

test('invalid asset formats fail while changed valid media remains usable', () => {
  const url = 'https://seer2-resource.yuuinih.com/png/pet/3.png'
  assert.throws(() => verifyAsset(Buffer.from('<html>not found</html>'), url), /格式/)
  assert.throws(() => verifyAsset(Buffer.alloc(0), url), /Empty/)
  const bytes = Buffer.alloc(24)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  bytes.write('IHDR', 12)
  bytes.writeUInt32BE(1, 16)
  bytes.writeUInt32BE(1, 20)
  const locked = verifyAsset(bytes, url)
  assert.deepEqual(verifyAsset(bytes, url), locked)
  assert.throws(() => verifyAsset(bytes, url, '0'.repeat(64)), /hash mismatch/)
  assert.equal(verifyAsset(Buffer.concat([bytes, Buffer.from([4])]), url).size, bytes.length + 1)
})
