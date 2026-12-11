import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopUpdateTarget, selectDesktopRelease } from '../desktop-update.ts'

const release = (version: string, names: string[], prerelease = false) => ({
  tag_name: `arcadia-eternity-v${version}`, draft: false, prerelease,
  assets: names.map(name => ({ name })),
})

test('Windows offline never selects ordinary or macOS artifacts', () => {
  const target = desktopUpdateTarget('win32', 'x64', true)
  const name = target.artifact('4.2.0')
  assert.equal(target.manifest, 'offline.yml')
  const correct = release('4.2.0', [name, name + '.blockmap', 'offline.yml'])
  const ordinary = release('4.3.0', ['Arcadia-Eternity-4.3.0-win-x64.exe', 'latest.yml'])
  assert.equal(selectDesktopRelease([ordinary, correct], '4.1.0', target)?.name, name)
  const oldName = target.artifact('4.1.0')
  const old = release('4.1.0', [oldName, oldName + '.blockmap', 'offline.yml'])
  assert.equal(
    selectDesktopRelease([correct, old], '4.1.0', target)?.previousBase,
    'https://github.com/arcadia-eternity/arcadia-eternity/releases/download/arcadia-eternity-v4.1.0',
  )
  assert.equal(selectDesktopRelease([correct], '4.2.0', target), undefined)
  assert.throws(() => selectDesktopRelease([ordinary], '4.1.0', target), /No compatible/)
})

test('macOS selects architecture and variant and stable clients ignore prereleases', () => {
  const target = desktopUpdateTarget('darwin', 'arm64', true)
  const good = release('4.2.0', [target.artifact('4.2.0')])
  const wrong = release('4.3.0', ['Arcadia-Eternity-Offline-4.3.0-mac-x64.dmg'])
  const preview = release('5.0.0-beta.1', [target.artifact('5.0.0-beta.1')], true)
  assert.equal(selectDesktopRelease([preview, wrong, good], '4.1.0', target)?.version, '4.2.0')
  assert.equal(selectDesktopRelease([preview, good], '5.0.0-beta.0', target)?.version, '5.0.0-beta.1')
  assert.equal(desktopUpdateTarget('linux', 'x64', true).manifest, 'offline-linux.yml')
})
