import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import YAML from 'yaml'
import { desktopPruneCandidates, pruneDesktopR2 } from './prune-desktop-r2.mjs'
import {
  desktopReleaseAssetNames,
  desktopReleaseTargets,
  inspectDesktopReleaseTarget,
  releaseVersion,
} from './desktop-release-assets.mjs'

async function fixture(t, platform, arch = 'x64', version = '4.1.0') {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-release-assets-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const target = desktopReleaseTargets.find(candidate => candidate.platform === platform && candidate.arch === arch)
  const { binaries, installer, all } = desktopReleaseAssetNames(version, target)
  for (const name of binaries) await writeFile(join(directory, name), `isolated desktop fixture for ${name}\n`)
  let manifestFile, manifest
  if (target.manifest) {
    const data = await readFile(join(directory, installer))
    const sha512 = createHash('sha512').update(data).digest('base64')
    manifest = {
      version,
      files: [{ url: installer, sha512, size: data.length, ...(platform === 'linux' && { blockMapSize: 8 }) }],
      path: installer,
      sha512,
      releaseDate: '2026-11-05T10:00:00.000Z',
    }
    manifestFile = join(directory, target.manifest)
    await writeFile(manifestFile, YAML.stringify(manifest))
  }
  return {
    directory,
    installer,
    all,
    manifestFile,
    manifest,
    validate: () => inspectDesktopReleaseTarget(directory, version, target),
  }
}

test('release versions are normalized without accepting injected or ambiguous version text', () => {
  for (const [input, expected] of [
    ['v4.1.0', '4.1.0'],
    ['4.1.0-preview.2', '4.1.0-preview.2'],
    ['4.1.0+build.7', '4.1.0+build.7'],
  ])
    assert.equal(releaseVersion(input), expected)
  for (const value of [
    undefined,
    null,
    42,
    '',
    'v',
    'vv4.1.0',
    '4.1',
    '04.1.0',
    '4.1.0-preview.01',
    '9007199254740992.1.0',
    ' 4.1.0',
    '4.1.0\nnext=value',
    '../4.1.0',
    '4.1.0$(touch marker)',
    '4.1.0; echo injected',
    `4.1.0-${'a'.repeat(129)}`,
  ])
    assert.throws(() => releaseVersion(value), /valid SemVer/, String(value))
})

test('each platform validates its own release assets', async t => {
  for (const { platform, arch } of desktopReleaseTargets) {
    await t.test(`${platform}-${arch}`, async t => {
      const f = await fixture(t, platform, arch, '4.1.0-preview.1+build.2')
      await mkdir(join(f.directory, `${platform}-unpacked`))
      await writeFile(join(f.directory, 'builder-debug.yml'), 'ignored: true')
      const assets = await f.validate()
      assert.deepEqual(
        assets.map(asset => asset.name),
        f.all,
      )
      assert.equal(
        assets.some(asset => asset.name.endsWith('.tar')),
        platform === 'linux',
      )
      assert.equal(
        assets.some(asset => asset.name.endsWith('.blockmap')),
        platform === 'win32',
      )
      for (const asset of assets) {
        const content = await readFile(join(f.directory, asset.name))
        assert.equal(asset.sha256, createHash('sha256').update(content).digest('hex'))
        assert.equal(asset.sha512, createHash('sha512').update(content).digest('base64'))
        assert.equal(asset.md5, createHash('md5').update(content).digest('base64'))
        assert.equal(asset.size, content.length)
      }
    })
  }
})

test('a platform cannot publish an unexpected asset, a missing sidecar or a linked installer', async t => {
  const f = await fixture(t, 'win32')
  const sidecar = join(f.directory, `${f.installer}.blockmap`)
  await rm(sidecar)
  await assert.rejects(f.validate, /unexpected or missing asset/)
  await writeFile(sidecar, 'blockmap')
  const oldChannel = join(f.directory, 'offline.yml')
  await writeFile(oldChannel, 'legacy: true')
  await assert.rejects(f.validate, /unexpected or missing asset/)
  await rm(oldChannel)
  const installer = join(f.directory, f.installer)
  await rm(installer)
  await symlink(sidecar, installer)
  await assert.rejects(f.validate, /expected a regular file/)
})

test('update manifests must match the installer bytes, size, version and relative name', async t => {
  const f = await fixture(t, 'win32')
  for (const [change, error] of [
    [
      m => {
        m.version = '4.0.0'
      },
      /manifest version/,
    ],
    [
      m => {
        m.files[0].sha512 = 'mismatch'
      },
      /does not match its artifact/,
    ],
    [
      m => {
        m.files[0].size++
      },
      /does not match its artifact/,
    ],
    [
      m => {
        m.files[0].url = `../${f.installer}`
      },
      /does not match its artifact/,
    ],
    [
      m => {
        m.path = 'bogus.exe'
      },
      /legacy update path/,
    ],
  ]) {
    const manifest = structuredClone(f.manifest)
    change(manifest)
    await writeFile(f.manifestFile, YAML.stringify(manifest))
    await assert.rejects(f.validate, error)
  }
})

test('Linux update metadata requires an embedded AppImage blockmap', async t => {
  const f = await fixture(t, 'linux')
  delete f.manifest.files[0].blockMapSize
  await writeFile(f.manifestFile, YAML.stringify(f.manifest))
  await assert.rejects(f.validate, /invalid embedded AppImage blockmap size/)
})

function mirroredAssets(version) {
  const names = desktopReleaseTargets.flatMap(target => desktopReleaseAssetNames(version, target).all)
  return [...names, 'desktop-release-provenance.json'].map(name => ({ key: `v${version}/${name}`, size: 100 }))
}

const active = { stable: '6.10.0', preview: null, website: '6.10.0', publishing: '6.10.0' }
const published = ['6.9.0', '6.10.0', '6.7.0', '6.8.0'].flatMap(mirroredAssets)

test('R2 counts only complete releases in SemVer order and protects all live targets', () => {
  const objects = [
    ...published,
    ...mirroredAssets('6.11.0').slice(1),
    ...mirroredAssets('6.12.0').slice(0, -1),
    ...mirroredAssets('6.5.0-beta.1'),
    ...mirroredAssets('6.4.0'),
    ...mirroredAssets('6.3.0'),
    ...mirroredAssets('6.2.0'),
    ...mirroredAssets('invalid'),
  ]
  const candidates = desktopPruneCandidates(objects, {
    stable: '6.4.0',
    preview: '6.5.0-beta.1',
    website: '6.3.0',
    publishing: '6.2.0',
  })
  assert.deepEqual(
    candidates.map(item => item.version),
    ['6.7.0'],
  )
  assert.throws(() => desktopPruneCandidates(objects, { ...active, preview: '6.11.0' }), /active channel/)
  assert.throws(() => desktopPruneCandidates(objects, { ...active, stable: null }), /active channel/)
})

function cleanupFixture() {
  const removed = []
  const objects = [
    ...structuredClone(published),
    { key: 'v6.7.0/custom.zip', size: 12 },
    { key: 'desktop-releases.json', size: 12 },
  ]
  const storage = { list: () => objects, remove: keys => removed.push(...keys) }
  const files = mirroredAssets('6.7.0')
    .slice(0, -1)
    .map(({ key, size }) => ({ name: key.split('/')[1], size, sha256: 'a'.repeat(64) }))
  const bytes = Buffer.from(JSON.stringify({ format: 'arcadia.desktop-release/1', version: '6.7.0', files }))
  const assets = files.map(({ name, size, sha256 }) => ({ name, size, state: 'uploaded', digest: `sha256:${sha256}` }))
  const name = 'desktop-release-provenance.json'
  objects.find(item => item.key === `v6.7.0/${name}`).size = bytes.length
  assets.push({
    name,
    size: bytes.length,
    state: 'uploaded',
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
  })
  const backup = { draft: false, tag_name: 'arcadia-eternity-v6.7.0', assets }
  const options = { protect: () => active, release: () => backup, inventory: () => bytes }
  return { removed, storage, backup, options }
}

test('R2 defaults to a dry run, removes only expected assets and keeps Windows differential updates', async () => {
  const { storage, options, removed } = cleanupFixture()
  await pruneDesktopR2(storage, options)
  assert.deepEqual(removed, [])
  await pruneDesktopR2(storage, { ...options, apply: true })
  assert.deepEqual(
    removed,
    mirroredAssets('6.7.0')
      .map(item => item.key)
      .filter(key => !key.endsWith('.blockmap')),
  )
  const remaining = storage.list().filter(item => !removed.includes(item.key))
  assert.deepEqual(desktopPruneCandidates(remaining, active), [])
})

test('R2 requires a published GitHub copy of every asset with matching name and size', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { storage, options, removed, backup } = cleanupFixture()
  const invalidReleases = [
    undefined,
    { ...backup, draft: true },
    { ...backup, tag_name: 'v6.7.1' },
    { ...backup, assets: backup.assets.slice(1) },
    { ...backup, assets: backup.assets.map(asset => ({ ...asset, size: 99 })) },
    { ...backup, assets: backup.assets.map(asset => ({ ...asset, state: 'new' })) },
    { ...backup, assets: [{ ...backup.assets[0], digest: 'sha256:wrong' }, ...backup.assets.slice(1)] },
  ]
  for (const release of invalidReleases)
    await pruneDesktopR2(storage, { ...options, release: () => release, apply: true })
  await pruneDesktopR2(storage, { ...options, inventory: () => Buffer.from('altered'), apply: true })
  assert.deepEqual(removed, [])
  assert.equal(warn.mock.callCount(), invalidReleases.length + 1)
  for (const call of warn.mock.calls)
    assert.deepEqual(call.arguments, [
      '::warning::Keeping v6.7.0 because its GitHub release is missing or differs from R2',
    ])
})

test('R2 skips concurrent publication and rechecks live versions immediately before deletion', async () => {
  const { storage, options, removed } = cleanupFixture()
  await pruneDesktopR2(storage, { ...options, apply: true, protect: () => null })
  let checks = 0
  const protect = () => (checks++ ? { ...active, website: '6.7.0' } : active)
  await assert.rejects(pruneDesktopR2(storage, { ...options, apply: true, protect }), /Active releases changed/)
  assert.deepEqual(removed, [])
})
