import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { build } from 'vite'
import { readEmbeddedArchives } from '@arcadia-eternity/pack-loader/node'
import { bundledLicenses } from '../../../scripts/bundled-licenses.ts'
import { webLicenses } from './web-licenses.ts'
import { battleWorkerBundle } from './battle-worker-bundle.ts'

const root = resolve(import.meta.dirname, '..')
const modulePath = name => JSON.stringify(fileURLToPath(import.meta.resolve(name)))
const manifest = (result, name) =>
  JSON.parse(result.output.find(file => file.fileName === `licenses/${name}.json`).source)

test('the upstream colord notice applies to the reviewed version and MIT declaration only', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-colord-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const pixi = createRequire(import.meta.resolve('pixi.js'))
  const entry = pixi.resolve('@pixi/colord')
  const inventory = async id => (await bundledLicenses(new Map([['main.js', [id]]])))[0][1]
  const current = await inventory(entry)
  assert.equal(
    current.licenseSource,
    'https://github.com/pixijs/colord/blob/5344fbf77b736f81cd33c21050021bc09bc9dd1d/LICENSE.md',
  )
  const digest = createHash('sha256').update(current.notices['LICENSE.md']).digest('hex')
  assert.equal(digest, '7613d4594ee8b6163926af3435dae61c9e3d5a27cd137bd76a543ba40002d8fc')
  const dir = join(directory, 'node_modules/@pixi/colord')
  await mkdir(dir, { recursive: true })
  const sample = async (version, license) => {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: current.name, version, license }))
    return (await inventory(join(dir, 'index.js'))).notices
  }
  assert.deepEqual(await sample('2.9.7', 'MIT'), {})
  assert.deepEqual(await sample('2.9.6', 'UNLICENSED'), {})
  await writeFile(join(dir, 'LICENSE'), 'Shipped terms')
  assert.deepEqual(await sample('2.9.6', 'MIT'), { LICENSE: 'Shipped terms' })
})

test('the renderer inventory follows lazy imports, live Workers, copied Ruffle files and archived notices', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-licenses-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const input = join(directory, 'entry.js')
  await writeFile(
    input,
    `
    import Worker from './bg.js?worker'
    import { gsap } from ${modulePath('gsap')}
    import RemovedWorker from './removed.js?worker'
    window.mount = () => [gsap, new Worker(), import(${modulePath('../src/utils/platformDetection.ts')})]
  `,
  )
  await writeFile(join(directory, 'bg.js'), `import { zip } from ${modulePath('fflate')}; self.zip = zip`)
  await writeFile(join(directory, 'removed.js'), `import { nanoid } from ${modulePath('nanoid')}; self.id = nanoid()`)
  const licenses = webLicenses(['ruffle.js', 'core.wasm'])
  const archive = 'bundled-packs/' + 'a'.repeat(64) + '.bin'
  const content = await packTar(
    Object.entries({
      'package/package.json': JSON.stringify({ name: 'example', version: '1.0.0', license: 'MIT' }),
      'package/LICENSE': 'Example terms',
      'package/dist/THIRD_PARTY_NOTICES.md': 'Example notice',
    }).map(([name, body]) => ({ header: { name, size: body.length, type: 'file' }, body })),
  )
  const result = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    worker: { format: 'es', plugins: () => [licenses.worker()] },
    plugins: [
      licenses.renderer,
      battleWorkerBundle(() => [
        licenses.worker(),
        {
          name: 'worker-fixture',
          load(id) {
            if (id.endsWith('/sandbox.worker.ts')) return `import mitt from ${modulePath('mitt')}; self.bus = mitt()`
            if (id.endsWith('/worker.ts') || id.endsWith('/customWorker.ts')) return 'self.ready = true'
          },
        },
      ]),
      {
        name: 'archive',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: archive, source: gzipSync(content) })
        },
      },
    ],
    build: { write: false, rolldownOptions: { input } },
  })
  const { packages, archives, missingLicenseFiles, review } = manifest(result, 'web')
  const dependency = name => packages.find(pkg => pkg.name === name)
  const ua = dependency('ua-parser-js')
  assert.match(ua.license, /AGPL/)
  assert.match(ua.outputs[0], /platformDetection/)
  assert.equal(ua.notices['LICENSE.md'], await readFile(join(root, 'node_modules/ua-parser-js/LICENSE.md'), 'utf8'))
  assert.match(ua.notices['src/main/ua-parser.mjs#copyright'], /Faisal Salman/)
  assert.ok(review.some(item => item.id === 'ua-parser-js@' + ua.version && item.reason === 'AGPL'))
  assert.match(dependency('gsap').license, /gsap.com/)
  assert.match(dependency('gsap').notices['README.md#license'], /https:\/\/gsap\.com\/standard-license/)
  assert.match(dependency('gsap').notices['gsap-core.js#copyright'], /Copyright .* GreenSock/)
  assert.ok(
    review.some(
      item => item.id === 'gsap@' + dependency('gsap').version && item.url === 'https://gsap.com/standard-license/',
    ),
  )
  assert.ok(missingLicenseFiles.includes('gsap@' + dependency('gsap').version))
  assert.match(dependency('fflate').outputs[0], /bg-.*\.js$/)
  assert.match(dependency('mitt').outputs[0], /sandbox-worker-.*\.js$/)
  assert.deepEqual(dependency('@ruffle-rs/ruffle').outputs, ['ruffle/core.wasm', 'ruffle/ruffle.js'])
  assert.deepEqual(Object.keys(dependency('@ruffle-rs/ruffle').notices), ['LICENSE_APACHE', 'LICENSE_MIT'])
  assert.equal(dependency('vite'), undefined)
  assert.equal(dependency('nanoid'), undefined)
  assert.deepEqual(archives, [
    {
      path: archive,
      name: 'example',
      version: '1.0.0',
      license: 'MIT',
      notices: ['package/LICENSE', 'package/dist/THIRD_PARTY_NOTICES.md'],
    },
  ])
  assert.ok(!JSON.stringify(packages).includes(root))
})

test('the separate service worker build includes bundled Workbox dependencies only', async () => {
  const result = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [webLicenses(['ruffle.js']).serviceWorker],
    build: { write: false, rolldownOptions: { input: join(root, 'src/app/sw.ts') } },
  })
  const { packages, review } = manifest(result, 'sw')
  assert.deepEqual(review, [])
  assert.ok(packages.some(pkg => pkg.name === 'workbox-precaching' && pkg.notices.LICENSE))
  assert.ok(!packages.some(pkg => pkg.name === 'workbox-build' || pkg.name === '@ruffle-rs/ruffle'))
})

test('offline Toy records the phantom community license and flags pinned media and the SDK for review', async () => {
  const { bytes } = (await readEmbeddedArchives()).find(archive => archive.namespace === 'expedition-phantom')
  const hash = createHash('sha256').update(bytes).digest('hex')
  // Preserve the tar and its manifest while changing the gzip header and therefore the archive integrity.
  const unpinned = bytes.slice()
  unpinned[4] ^= 1
  const otherHash = createHash('sha256').update(unpinned).digest('hex')
  const result = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [
      webLicenses(['ruffle.js']).renderer,
      {
        name: 'offline-toy',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'toy-sdk.js', source: 'fixture' })
          this.emitFile({ type: 'asset', fileName: 'bundled-packs/' + hash + '.bin', source: bytes })
          this.emitFile({ type: 'asset', fileName: 'bundled-packs/' + otherHash + '.bin', source: unpinned })
        },
      },
    ],
    build: { write: false, rolldownOptions: { input: fileURLToPath(import.meta.resolve('mitt')) } },
  })
  const { packages, assets, archives, missingLicenseFiles, review } = manifest(result, 'web')
  assert.ok(!packages.some(pkg => pkg.name === '@ruffle-rs/ruffle'))
  assert.equal(assets[0].path, 'toy-sdk.js')
  assert.match(assets[0].sha256, /^[\da-f]{64}$/)
  assert.equal(assets[0].license, null)
  assert.ok(missingLicenseFiles.includes('toy-sdk.js'))
  assert.ok(review.some(item => item.id === 'toy-sdk.js' && item.reason === 'redistribution'))
  const phantom = archives.find(archive => archive.path.includes(hash))
  assert.ok(archives.some(archive => archive.path.includes(otherHash)))
  assert.equal(review.filter(item => item.reason === 'media').length, 1)
  assert.equal(phantom.name, '@arcadia-eternity/shadow-phantom-community')
  assert.equal(phantom.license, 'MIT')
  assert.deepEqual(missingLicenseFiles, ['toy-sdk.js'])
  assert.deepEqual(phantom.notices, ['package/LICENSE'])
  const media = review.find(item => item.id === phantom.name + '@' + phantom.version)
  assert.equal(media.reason, 'media')
  assert.equal(media.archive, phantom.path)
  assert.ok(media.paths.includes('package/assets/fight.swf'))
  assert.ok(media.paths.includes('package/assets/portrait.png'))
  assert.ok(media.paths.includes('package/workshop-cover.png'))
  assert.ok(media.paths.includes('package/workshop-cover-thumb.png'))
})
