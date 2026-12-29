import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import semver from 'semver'
import loader from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }
import { channelUrl } from '../src/release-channels.ts'
import { fetchChannelCatalog, findChannelBaseUpdate, selectPackageUpdate } from '../src/registry-releases.ts'

const base = '@arcadia-eternity/data-pack-base'
const registry = 'https://registry.npmjs.org/'
const sri = name => 'sha512-' + createHash('sha512').update(name).digest('base64')

test('the official base requires health predicates on the host and markRelationsOf in Battle', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../../packs/base/package.json', import.meta.url), 'utf8'))
  const { version } = pkg
  const dist = { integrity: sri(base), tarball: registry + base + '/-/data-pack-base-' + version + '.tgz' }
  const metadata = { name: base, 'dist-tags': { latest: version }, versions: { [version]: { ...pkg, dist } } }
  assert.equal(selectPackageUpdate(metadata, base, '0.0.0', '7.0.1'), null)
  assert.equal(selectPackageUpdate(metadata, base, '0.0.0', '7.1.0'), null)
  assert.equal(selectPackageUpdate(metadata, base, '0.0.0', loader.arcadiaEngineVersion)?.version, version)
  assert.equal(semver.intersects(pkg.arcadiaSdkRange, '<7.10.0'), false)
})

async function fixture(t) {
  const responses = new Map()
  const release = { revision: 1, engine: '^7', base: { version: '7.3.0' }, environments: {} }
  const requests = []
  for (const suffix of ['default', 'training-120', 'random-battle']) {
    const pkg = JSON.parse(
      await readFile(new URL('../../../packs/environment-' + suffix + '/package.json', import.meta.url), 'utf8'),
    )
    pkg.dependencies = { ...pkg.dependencies, [base]: '7.3.0' }
    pkg.version = '7.3.0'
    pkg.dist = { integrity: sri(pkg.name) }
    release.environments[pkg.arcadiaEnvironment.id] = {
      version: pkg.version,
    }
    responses.set(registry + encodeURIComponent(pkg.name) + '/' + pkg.version, pkg)
  }
  const preview = structuredClone(release)
  const name = '@arcadia-eternity/environment-default'
  const url = registry + encodeURIComponent(name) + '/'
  const pkg = { ...responses.get(url + '7.3.0'), version: '7.4.1' }
  preview.environments['builtin-server'] = {
    version: pkg.version,
  }
  responses.set(url + pkg.version, pkg)
  responses.set(channelUrl, { schemaVersion: 2, stable: release, preview })
  responses.set(registry + encodeURIComponent(base), {
    name: base,
    'dist-tags': { latest: '7.9.0' },
    versions: {
      '7.3.0': {
        version: '7.3.0',
        engines: { arcadia: '^7' },
        dist: { integrity: sri(base), tarball: registry + base + '/-/data-pack-base-7.3.0.tgz' },
      },
    },
  })
  responses.set(registry + encodeURIComponent(base) + '/7.3.0', {
    name: base,
    ...responses.get(registry + encodeURIComponent(base)).versions['7.3.0'],
  })
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url)
    return responses.has(url) ? Response.json(responses.get(url)) : new Response(null, { status: 404 })
  })
  return { release, responses, requests, pkg }
}

test('stable defaults and preview opt-in resolve exact, different recipes without latest', async t => {
  const { requests } = await fixture(t)
  assert.equal((await fetchChannelCatalog('7.3.0')).packages[0].version, '7.3.0')
  assert.equal((await fetchChannelCatalog('7.3.0', undefined, undefined, 'preview')).packages[0].version, '7.4.1')
  assert.ok(requests.every(url => url === channelUrl || /\/7\.[0-9.]+$/.test(url)))
  const update = await findChannelBaseUpdate('7.2.0', 'preview')
  assert.equal(update.version, '7.3.0')
  assert.equal(update.release.environments['builtin-server'].version, '7.4.1')
  assert.equal(await findChannelBaseUpdate('7.3.0'), null)
})
test('invalid, missing or incompatible channel never falls through to registry discovery', async t => {
  const { requests, release, responses } = await fixture(t)
  await assert.rejects(fetchChannelCatalog('7.3.0', undefined, undefined, 'custom'))
  await assert.rejects(fetchChannelCatalog('7.2.0'), /CHANNEL_BASE_MISMATCH/)
  release.engine = '^99.0.0'
  await assert.rejects(findChannelBaseUpdate('7.2.0'), /INCOMPATIBLE_RELEASE_CHANNEL/)
  responses.clear()
  await assert.rejects(fetchChannelCatalog('7.3.0'), /404/)
  assert.ok(requests.every(url => url === channelUrl))
})
test('a changed archive or rule invalidates the selection', async t => {
  const { responses, pkg } = await fixture(t)
  responses.get(registry + encodeURIComponent(base) + '/7.3.0').version = '7.3.1'
  await assert.rejects(findChannelBaseUpdate('7.2.0'), /CHANNEL_BASE_MISMATCH/)
  const mirror = 'https://mirror.test/'
  for (const [url, manifest] of responses) {
    if (url.startsWith(registry)) responses.set(url.replace(registry, mirror), structuredClone(manifest))
  }
  const changed = responses.get(mirror + encodeURIComponent(pkg.name) + '/' + pkg.version)
  changed.arcadiaEnvironment.name = 'tampered'
  await assert.rejects(
    fetchChannelCatalog('7.3.0', mirror, undefined, 'preview'),
    /OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/,
  )
})

test('only canonical npm metadata can authorize mirror downloads, without channel hashes', async t => {
  const { requests, responses } = await fixture(t)
  const update = await findChannelBaseUpdate('7.2.0', undefined, undefined, 'https://registry.npmmirror.com/')
  assert.equal(update.integrity, sri(base))
  assert.ok(requests.every(url => url === channelUrl || url.startsWith(registry)))
  const url = registry + encodeURIComponent(base) + '/7.3.0'
  responses.get(url).dist.integrity = 'invalid'
  await assert.rejects(findChannelBaseUpdate('7.2.0'), /无效的发行归档/)
  responses.delete(url)
  await assert.rejects(findChannelBaseUpdate('7.2.0'), /404/)
  assert.ok(!requests.includes(registry + encodeURIComponent(base)))
})
