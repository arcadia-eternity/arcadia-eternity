import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import YAML from 'yaml'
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
