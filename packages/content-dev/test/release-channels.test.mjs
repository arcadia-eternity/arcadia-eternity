import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { channelUrl, recipeIdentity } from '../src/release-channels.ts'
import { fetchChannelCatalog, findChannelBaseUpdate } from '../src/registry-releases.ts'

const base = '@arcadia-eternity/data-pack-base'
const registry = 'https://registry.npmjs.org/'
const sri = name => 'sha512-' + createHash('sha512').update(name).digest('base64')
async function fixture(t) {
  const responses = new Map()
  const release = { revision: 1, engine: '^7', base: { version: '7.3.0', integrity: sri(base) }, environments: {} }
  const requests = []
  for (const suffix of ['default', 'training-120', 'random-battle']) {
    const pkg = JSON.parse(
      await readFile(new URL('../../../packs/environment-' + suffix + '/package.json', import.meta.url), 'utf8'),
    )
    pkg.dependencies = { [base]: '7.3.0', ...pkg.arcadiaShippedDependencies }
    pkg.version = '7.3.0'
    pkg.dist = { integrity: sri(pkg.name) }
    release.environments[pkg.arcadiaEnvironment.id] = {
      version: pkg.version,
      integrity: pkg.dist.integrity,
      digest: createHash('sha256').update(recipeIdentity(pkg)).digest('hex'),
    }
    responses.set(registry + encodeURIComponent(pkg.name) + '/' + pkg.version, pkg)
  }
  const preview = structuredClone(release)
  const name = '@arcadia-eternity/environment-default'
  const url = registry + encodeURIComponent(name) + '/'
  const pkg = { ...responses.get(url + '7.3.0'), version: '7.4.1' }
  preview.environments['builtin-server'] = {
    version: pkg.version,
    integrity: pkg.dist.integrity,
    digest: createHash('sha256').update(recipeIdentity(pkg)).digest('hex'),
  }
  responses.set(url + pkg.version, pkg)
  responses.set(channelUrl, { schemaVersion: 1, stable: release, preview })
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
  const { release, pkg } = await fixture(t)
  release.base.integrity = sri('changed')
  await assert.rejects(findChannelBaseUpdate('7.2.0'), /CHANNEL_BASE_MISMATCH/)
  pkg.arcadiaEnvironment.name = 'tampered'
  await assert.rejects(
    fetchChannelCatalog('7.3.0', undefined, undefined, 'preview'),
    /OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/,
  )
})
