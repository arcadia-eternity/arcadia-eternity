import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopUpdateTarget, findDesktopUpdate, selectDesktopRelease } from '../desktop-update.ts'

const release = (version: string, names: string[], prerelease = false) => ({
  tag_name: `arcadia-eternity-v${version}`,
  draft: false,
  prerelease,
  assets: names.map(name => ({ name })),
})

test('Windows resolves the shared installer and matching previous blockmap', () => {
  const target = desktopUpdateTarget('win32', 'x64')
  const name = target.artifact('4.2.0')
  assert.equal(target.manifest, 'latest.yml')
  const correct = release('4.2.0', [name, name + '.blockmap', 'latest.yml', 'Arcadia-Eternity-Offline-Media-4.2.0.tar'])
  const incomplete = release('4.3.0', ['Arcadia-Eternity-4.3.0-win-x64.exe', 'latest.yml'])
  const legacy = 'Arcadia-Eternity-Offline-4.4.0-win-x64.exe'
  const offlineOnly = release('4.4.0', [legacy, legacy + '.blockmap', 'offline.yml'])
  assert.equal(selectDesktopRelease([incomplete, offlineOnly, correct], '4.1.0', target)?.name, name)
  const oldName = target.artifact('4.1.0')
  const old = release('4.1.0', [oldName, oldName + '.blockmap', 'latest.yml'])
  assert.equal(
    selectDesktopRelease([correct, old], '4.1.0', target)?.previousBase,
    'https://github.com/arcadia-eternity/arcadia-eternity/releases/download/arcadia-eternity-v4.1.0',
  )
  assert.equal(selectDesktopRelease([correct], '4.2.0', target), undefined)
  assert.throws(() => selectDesktopRelease([incomplete, offlineOnly], '4.1.0', target), /No compatible/)
})

test('macOS selects the matching architecture and stable clients ignore prereleases', () => {
  const target = desktopUpdateTarget('darwin', 'arm64')
  const good = release('4.2.0', [target.artifact('4.2.0')])
  const wrong = release('4.3.0', ['Arcadia-Eternity-4.3.0-mac-x64.dmg', 'Arcadia-Eternity-Offline-4.3.0-mac-arm64.dmg'])
  const preview = release('5.0.0-beta.1', [target.artifact('5.0.0-beta.1')], true)
  assert.equal(selectDesktopRelease([preview, wrong, good], '4.1.0', target)?.version, '4.2.0')
  assert.equal(selectDesktopRelease([preview, good], '5.0.0-beta.0', target)?.version, '5.0.0-beta.1')
})

test('Linux uses the shared AppImage and its standard manifest', () => {
  const target = desktopUpdateTarget('linux', 'x64')
  const name = target.artifact('4.2.0')
  assert.equal(target.manifest, 'latest-linux.yml')
  const shared = release('4.2.0', [name, 'latest-linux.yml'])
  const legacy = release('4.3.0', ['Arcadia-Eternity-Offline-4.3.0-linux-x64.AppImage', 'offline-linux.yml'])
  assert.equal(selectDesktopRelease([shared, legacy], '4.1.0', target)?.name, name)
})

test('R2 supplies update metadata and both differential base URLs', async () => {
  const base = 'https://downloads.example.test/desktop'
  const target = desktopUpdateTarget('win32', 'x64')
  const request = async (url: string) => {
    assert.equal(url, `${base}/desktop-releases.json`)
    return Response.json({ format: 'arcadia.desktop-releases/1', stable: '4.2.0', preview: '4.3.0-beta.1' })
  }
  assert.deepEqual(await findDesktopUpdate('4.1.0', target, request, base), {
    version: '4.2.0',
    name: target.artifact('4.2.0'),
    base: `${base}/v4.2.0`,
    previousBase: `${base}/v4.1.0`,
  })
  assert.equal((await findDesktopUpdate('4.3.0-beta.0', target, request, base))?.version, '4.3.0-beta.1')
  assert.equal(await findDesktopUpdate('4.2.0', target, request, base), undefined)
})

test('unavailable R2 metadata falls back to the GitHub release', async () => {
  const target = desktopUpdateTarget('darwin', 'arm64')
  const asset = target.artifact('4.2.0')
  const result = await findDesktopUpdate(
    '4.1.0',
    target,
    async url => {
      if (url.endsWith('/desktop-releases.json')) return new Response(null, { status: 404 })
      assert.match(url, /^https:\/\/api\.github\.com\//)
      return Response.json([release('4.2.0', [asset])])
    },
    'https://downloads.example.test',
  )
  assert.equal(result?.name, asset)
  assert.match(result?.base ?? '', /^https:\/\/github\.com\//)
})
