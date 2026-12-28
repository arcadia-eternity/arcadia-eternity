import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { build } from 'vite'
import { webLicenses } from './web-licenses.ts'
import { battleWorkerBundle } from './battle-worker-bundle.ts'

const root = resolve(import.meta.dirname, '..')
const modulePath = name => JSON.stringify(fileURLToPath(import.meta.resolve(name)))
const manifest = (result, name) =>
  JSON.parse(result.output.find(file => file.fileName === `licenses/${name}.json`).source)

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
  const { packages, archives, missingLicenseFiles } = manifest(result, 'web')
  const dependency = name => packages.find(pkg => pkg.name === name)
  const ua = dependency('ua-parser-js')
  assert.match(ua.license, /AGPL/)
  assert.match(ua.outputs[0], /platformDetection/)
  assert.equal(ua.notices['LICENSE.md'], await readFile(join(root, 'node_modules/ua-parser-js/LICENSE.md'), 'utf8'))
  assert.match(dependency('gsap').license, /gsap.com/)
  assert.match(dependency('gsap').notices['README.md#license'], /https:\/\/gsap\.com\/standard-license/)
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
  const { packages } = manifest(result, 'sw')
  assert.ok(packages.some(pkg => pkg.name === 'workbox-precaching' && pkg.notices.LICENSE))
  assert.ok(!packages.some(pkg => pkg.name === 'workbox-build' || pkg.name === '@ruffle-rs/ruffle'))
})

test('offline Toy includes the pinned SDK and omits the removed Ruffle directory', async () => {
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
        },
      },
    ],
    build: { write: false, rolldownOptions: { input: fileURLToPath(import.meta.resolve('mitt')) } },
  })
  const { packages, assets } = manifest(result, 'web')
  assert.ok(!packages.some(pkg => pkg.name === '@ruffle-rs/ruffle'))
  assert.equal(assets[0].path, 'toy-sdk.js')
  assert.match(assets[0].sha256, /^[\da-f]{64}$/)
})
