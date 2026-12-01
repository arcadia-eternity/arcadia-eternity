import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-arcadia-engine-ranges.mjs', import.meta.url))
const base = 'packs/base/package.json'
const slow = 'examples/ugc/slow/package.json'

async function runCheck(t, version, baseEngines, slowEngines) {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-engine-ranges-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const manifests = [
    ['package.json', { version }],
    [base, { engines: baseEngines }],
    [slow, { engines: slowEngines }],
  ]
  await Promise.all(
    manifests.map(async ([relativePath, manifest]) => {
      const path = join(directory, relativePath)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, JSON.stringify(manifest))
    }),
  )
  const result = spawnSync(process.execPath, [script, directory], { encoding: 'utf8' })
  assert.ifError(result.error)
  return result
}

for (const version of ['5.9.0', '6.0.0']) {
  const range = `^${version[0]}.0.0`
  test(`accepts Arcadia ${version} with ${range} in both manifests`, async t => {
    const result = await runCheck(t, version, { arcadia: range }, { arcadia: range })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.stdout.trim().split('\n'), [
      `${base}: Arcadia ${version} satisfies ${range}`,
      `${slow}: Arcadia ${version} satisfies ${range}`,
    ])
  })
}

for (const path of [base, slow]) {
  test(`rejects Arcadia 6.0.0 when ${path} still requires ^5`, async t => {
    const compatible = { arcadia: '^6.0.0' }
    const incompatible = { arcadia: '^5.0.0' }
    const result = await runCheck(
      t,
      '6.0.0',
      path === base ? incompatible : compatible,
      path === slow ? incompatible : compatible,
    )
    assert.equal(result.status, 1)
    assert.equal(result.stderr.trim(), `${path} requires Arcadia ^5.0.0, release client is 6.0.0`)
  })
}

for (const [description, engines] of [
  ['missing engines', undefined],
  ['missing range', {}],
  ['malformed range', { arcadia: 'not-semver' }],
  ['blank range', { arcadia: ' ' }],
  ['non-string range', { arcadia: 6 }],
  ['oversized range', { arcadia: '^6.0.0'.padEnd(257) }],
]) {
  test(`rejects ${description} in the slow example`, async t => {
    const result = await runCheck(t, '6.0.0', { arcadia: '^6.0.0' }, engines)
    assert.equal(result.status, 1)
    assert.equal(result.stderr.trim(), `${slow}: declare a valid engines.arcadia range`)
  })
}

test('rejects a malformed root version', async t => {
  const result = await runCheck(t, '6', { arcadia: '^6.0.0' }, { arcadia: '^6.0.0' })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), 'package.json: declare a valid Arcadia client version')
})
