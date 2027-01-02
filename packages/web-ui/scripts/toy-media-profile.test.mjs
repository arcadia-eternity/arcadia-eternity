import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildMediaDistribution } from './media-distribution.mjs'
import { toyCdnKind, toyMediaProfile } from './toy-media-profile.mjs'

test('Toy previews preload animations, load music on demand and keep static fallback assets bundled', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'toy-profile-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const rows = [
    'https://seer2-pet-resource.yuuinih.com/public/fight/121.swf',
    'https://seer2-resource.yuuinih.com/effect/1.swf',
    'https://seer2-resource.yuuinih.com/png/pet/121.png',
    'https://seer2-resource.yuuinih.com/sound/1.mp3',
    'https://seer2-resource.yuuinih.com/music/battle/BGM_1002.mp3',
  ].map((source, i) => ({ kind: 'http', source, sha256: String(i).repeat(64) }))
  assert.deepEqual(
    rows.map(row => toyCdnKind(row.source)),
    ['swf', 'swf', 'image', 'audio', 'music'],
  )
  assert.equal(toyCdnKind('https://seer2-resource.yuuinih.com.example.org/1.swf'), undefined)
  const cdn = await buildMediaDistribution(dir, rows, toyMediaProfile(true, true), () =>
    assert.fail('unexpected encode'),
  )
  assert.deepEqual(cdn.preloadArchives, [])
  for (const row of rows)
    assert.equal(cdn.routes[row.sha256], row.source.includes('/music/') ? 'remote' : 'remote-preload')
  for (const animations of [true, false]) {
    const config = toyMediaProfile(animations)
    const manifest = await buildMediaDistribution(dir, rows, config, async row => {
      assert(!row.source.endsWith('.swf'))
      return Buffer.from(row.source)
    })
    assert.equal(manifest.staticRenderer, !animations)
    assert.equal(manifest.unlisted, 'excluded')
    const movie = animations ? 'remote-preload' : 'excluded'
    assert.deepEqual(
      rows.map(row => manifest.routes[row.sha256]),
      [movie, movie, 'bundled-preload', 'bundled-preload', animations ? 'remote' : 'bundled-preload'],
    )
  }
})
