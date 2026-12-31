import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { suggest, proposedVersions, checkRevision, inspectRelease, snapshot } from './release-control.mjs'
import { downloadArchive, validateSource } from '../packages/pack-loader/scripts/shipped-source.mjs'
import { releaseChannels } from '../packages/content-dev/src/release-channels.ts'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const checked = read('releases/stable.json')
test('channels reject unknown keys, incomplete sets and unpinned releases', () => {
  releaseChannels.parse(checked)
  for (const change of [
    c => delete c.stable.environments['training-120'],
    c => (c.stable.base.version = 'latest'),
    c => (c.stable.engine = ' '),
    c => (c.stable.revision = 0),
    c => (c.stable.url = 'https://invalid'),
    c => (c.stable.environments['random-battle'].digest = 'broken'),
  ]) {
    const c = structuredClone(checked)
    change(c)
    assert.throws(() => releaseChannels.parse(c))
  }
})

test('a single stable PR can advance or roll back with an increasing revision', () => {
  const before = releaseChannels.parse(checked)
  const candidate = structuredClone(checked)
  candidate.stable.environments['training-120'].version = '7.1.0'
  assert.throws(() => checkRevision(before, releaseChannels.parse(candidate)), /修订号/)
  candidate.stable.revision++
  checkRevision(before, releaseChannels.parse(candidate))
  assert.throws(() => checkRevision(before, { ...candidate, preview: before.stable }), /stable/)
})

test('automated proposals wait for all consumers and never downgrade', () => {
  const stable = checked.stable
  const manifests = Object.fromEntries(
    Object.entries(stable.environments).map(([id, p]) => [
      id,
      { version: p.version, dependencies: { '@arcadia-eternity/data-pack-base': stable.base.version } },
    ]),
  )
  const first = manifests['builtin-server']
  first.version = '90.0.0'
  assert.equal(proposedVersions(stable, manifests)['builtin-server'], first.version)
  first.dependencies['@arcadia-eternity/data-pack-base'] = '90.0.0'
  assert.equal(proposedVersions(stable, manifests), null)
  for (const m of Object.values(manifests)) m.dependencies['@arcadia-eternity/data-pack-base'] = '90.0.0'
  assert.equal(proposedVersions(stable, manifests), null)
  for (const m of Object.values(manifests)) m.version = '90.0.0'
  assert.equal(proposedVersions(stable, manifests).base, '90.0.0')
  first.version = '0.0.1'
  assert.equal(proposedVersions(stable, manifests), null)
})

test('plan separates the SDK, propagates a base update and flags partial SDK publication', () => {
  const row = { component: '客户端', workspace: '7.5.0', npm: '—', stable: '—', source: '有变更' }
  assert.equal(suggest(row, 'minor').batch, suggest({ ...row, component: '基础包' }, 'minor').batch)
  assert.notEqual(suggest(row, 'minor').batch, suggest({ ...row, component: 'SDK' }, 'minor').batch)
  assert.equal(suggest({ ...row, component: 'SDK', npm: '7.5.0,7.4.0' }, 'minor').next, null)
  const env = { ...row, component: 'training-120', source: '无变更', npm: '7.5.0', stable: '7.5.0' }
  assert.equal(suggest(env, 'patch', '7.4.0', '7.3.0').next, '7.5.1')
  assert.equal(suggest(env, 'patch', '7.3.0', '7.3.0').next, null)
})

test('an exact proposal verifies the full graph and rejects a changed dependency or recipe', async () => {
  const base = '@arcadia-eternity/data-pack-base'
  const versions = {
    base: '7.3.0',
    'builtin-server': read('packs/environment-default/package.json').version,
    'training-120': '7.5.0',
    'random-battle': '7.6.0',
  }
  const metadata = {}
  function add(name, version, fields = {}) {
    metadata[name] = {
      name,
      version,
      engines: { arcadia: '*' },
      dist: {
        integrity: 'sha512-' + createHash('sha512').update(name).digest('base64'),
        tarball: 'https://registry.npmjs.org/' + name + '/-/' + name.split('/')[1] + '-' + version + '.tgz',
      },
      ...fields,
    }
  }
  add(base, versions.base)
  for (const suffix of ['default', 'training-120', 'random-battle']) {
    const { name, arcadiaEnvironment, dependencies } = read('packs/environment-' + suffix + '/package.json')
    add(name, versions[arcadiaEnvironment.id], {
      arcadiaEnvironment,
      dependencies: { ...dependencies, [base]: versions.base },
    })
    for (const [name, version] of Object.entries(dependencies)) {
      if (name === base) continue
      add(name, version, { dependencies: { [base]: '^7' } })
    }
  }
  const get = async (name, version) => {
    assert.equal(metadata[name].version, version)
    return metadata[name]
  }
  const plan = await snapshot(versions, 2, '^7', get)
  await inspectRelease(plan, get)
  const pkg = metadata['@arcadia-eternity/environment-default']
  const dep = metadata[Object.keys(pkg.dependencies).find(n => n !== base)]
  dep.dependencies[base] = '^8'
  await assert.rejects(inspectRelease(plan, get), /不支持基础包/)
  dep.dependencies[base] = '^7'
  pkg.arcadiaEnvironment.name += '!'
  await assert.rejects(inspectRelease(plan, get), /元数据/)
})

test('the expedition release pin binds the namespace, repository, version and archive digest', async t => {
  const { extensions } = read('packages/expedition/standard-packages.json')
  const pin = extensions.find(p => p.namespace === 'expedition-phantom')
  for (const entry of extensions) validateSource(entry)
  for (const changed of [
    { resolved: pin.resolved.replace('github.com', 'example.com') },
    { version: '0.0.0' },
    { namespace: 'other-community' },
    { name: '@arcadia-eternity/other-community' },
  ])
    assert.throws(() => validateSource({ ...pin, ...changed }), /Unexpected bundled package source/)

  let location = 'https://example.com/asset'
  const request = t.mock.method(globalThis, 'fetch', async url =>
    url === pin.resolved ? Response.redirect(location) : new Response('other bytes'),
  )
  await assert.rejects(downloadArchive(pin), /Unexpected release asset host/)
  assert.equal(request.mock.callCount(), 1)
  location = 'https://release-assets.githubusercontent.com/asset'
  await assert.rejects(downloadArchive(pin), /SHA-512 mismatch/)
})
