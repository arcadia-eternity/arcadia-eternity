import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopUpdateTarget, selectDesktopRelease } from '../desktop-update.ts'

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
