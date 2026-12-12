import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { catalogMaterialDigest, withShippedEnvironmentProject } from '@arcadia-eternity/pack-loader/node'
import { stageBundledOfficialEnvironmentPackages } from '@arcadia-eternity/content-sdk/management-workspace'
import {
  selectPackageUpdate,
  selectServerBase,
  startAutomaticContentUpdates,
} from '@arcadia-eternity/content-sdk/managed-projects'

test('background content checks retry offline, avoid overlapping downloads and cancel on quit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const attempts = []
  const errors = []
  const download = Promise.withResolvers()
  const stop = startAutomaticContentUpdates(
    async ({ signal }) => {
      attempts.push(signal)
      if (attempts.length === 1) throw new Error('offline')
      if (attempts.length === 2) return download.promise
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
    error => errors.push(error.message),
  )
  const tick = async ms => {
    t.mock.timers.tick(ms)
    await new Promise(resolve => setImmediate(resolve))
  }
  assert.equal(attempts.length, 0)
  await tick(3000)
  assert.deepEqual(errors, ['offline'])
  await tick(15 * 60000 - 1)
  assert.equal(attempts.length, 1)
  await tick(1)
  await tick(6 * 3600000)
  assert.equal(attempts.length, 2)
  download.resolve()
  await tick(0)
  await tick(6 * 3600000)
  assert.equal(attempts.length, 3)
  await stop()
  assert.equal(attempts[2].aborted, true)
  await tick(12 * 3600000)
  assert.equal(attempts.length, 3)
})

test('selects the newest declared compatible stable release for each npm package', () => {
  const name = '@community/pets'
  const metadata = { name, 'dist-tags': { latest: '8.1.0' }, versions: {} }
  const versions = {
    '7.0.0': '^4.0.0',
    '7.1.0': '^4.0.0',
    '7.2.0': '',
    '7.3.0': undefined,
    '8.0.0-beta.1': '^4.0.0',
    '8.1.0': '^5',
    '9.0.0': '*',
  }
  for (const [version, range] of Object.entries(versions)) {
    metadata.versions[version] = {
      version,
      engines: { arcadia: range },
      dist: {
        integrity: 'sha512-' + Buffer.alloc(64).toString('base64'),
        tarball: `https://registry.npmjs.org/${name}/-/pets-${version}.tgz`,
      },
    }
  }
  assert.equal(selectPackageUpdate(metadata, name, '7.0.0', '4.11.0').version, '7.1.0')
  assert.equal(selectPackageUpdate(metadata, name, '7.1.0', '4.11.0'), null)
  assert.equal(selectPackageUpdate(metadata, name, '7.1.0', '5.1.0').version, '8.1.0')
  metadata.versions['7.1.0'].dist.integrity = ''
  assert.throws(() => selectPackageUpdate(metadata, name, '7.0.0', '4.11.0'), /归档/)
})

test('server resolves shipped, cached and pinned versions against the same offline material identity', async t => {
  const name = '@arcadia-eternity/data-pack-base'
  const root = await mkdtemp(join(tmpdir(), 'server-base-selection-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const shipped = join(root, 'shipped')
  await withShippedEnvironmentProject(resolve('packs/base'), project =>
    cp(join(project, 'node_modules', name), shipped, { recursive: true }),
  )
  const store = join(root, 'cache')
  await mkdir(store)
  const manifest = JSON.parse(await readFile(join(shipped, 'package.json')))
  const put = async (directory, version, range) => {
    await writeFile(
      join(directory, 'package.json'),
      JSON.stringify({ ...manifest, version, engines: { arcadia: range } }),
    )
  }
  await put(shipped, '2.0.0', '*')
  const cache = async (version, range) => {
    const release = join(store, version)
    const directory = join(release, 'package')
    await cp(shipped, directory, { recursive: true })
    await put(directory, version, range)
    const recipes = join(root, 'recipes-' + version)
    await mkdir(recipes)
    for (const suffix of ['default', 'training-120', 'random-battle']) {
      const recipe = JSON.parse(await readFile(resolve('packs/environment-' + suffix, 'package.json'), 'utf8'))
      await writeFile(join(recipes, 'environment-' + suffix + '.json'), JSON.stringify({ ...recipe, version }))
    }
    const catalog = await stageBundledOfficialEnvironmentPackages(version, release, specifier =>
      join(recipes, specifier.split('/')[1] + '.json'),
    )
    await writeFile(
      join(release, '.arcadia-release-digest'),
      createHash('sha256')
        .update(await catalogMaterialDigest(directory))
        .update('\0')
        .update(JSON.stringify(catalog))
        .digest('hex'),
    )
  }
  await cache('2.0.0', '*')
  await cache('3.0.0', '^4')
  await cache('4.0.0', '^5')
  assert.equal((await selectServerBase(store, shipped, '4.11.0')).version, '3.0.0')
  assert.equal((await selectServerBase(store, shipped, '5.0.0')).version, '4.0.0')
  const selected = await selectServerBase(store, shipped, '4.11.0', undefined, async directory => {
    if (directory !== shipped) throw new Error('invalid preset')
  })
  assert.equal(selected.directory, shipped)
  await cache('1.0.0', '*')
  const previous = await selectServerBase(store, shipped, '4.11.0', undefined, async directory => {
    if (directory !== join(store, '1.0.0', 'package')) throw new Error('unusable preset')
  })
  assert.equal(previous.version, '1.0.0')
  await assert.rejects(selectServerBase(store, shipped, '4.11.0', '4.0.0'), /No compatible/)
  const same = join(store, '2.0.0', 'package')
  assert.equal(await catalogMaterialDigest(same), await catalogMaterialDigest(shipped))
  assert.equal((await selectServerBase(store, shipped, '4.11.0', '2.0.0')).directory, shipped)
  const file = join(shipped, manifest.arcadia.effectArtifact)
  await writeFile(file, (await readFile(file, 'utf8')) + '\n')
  assert.notEqual(await catalogMaterialDigest(same), await catalogMaterialDigest(shipped))
  assert.equal((await selectServerBase(store, shipped, '4.11.0', '2.0.0')).directory, shipped)
  const recipePath = join(
    store,
    '3.0.0',
    'environment-packages',
    '@arcadia-eternity',
    'environment-default',
    'package.json',
  )
  const recipe = JSON.parse(await readFile(recipePath, 'utf8'))
  await writeFile(
    recipePath,
    JSON.stringify({
      ...recipe,
      arcadiaEnvironment: { ...recipe.arcadiaEnvironment, name: 'Changed preset' },
    }),
  )
  assert.equal((await selectServerBase(store, shipped, '4.11.0')).directory, shipped)
  await writeFile(recipePath, JSON.stringify(recipe))
  await writeFile(join(store, '3.0.0', 'package', manifest.arcadia.catalog), 'damaged')
  assert.equal((await selectServerBase(store, shipped, '4.11.0')).directory, shipped)
})
