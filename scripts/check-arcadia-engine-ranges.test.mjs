import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-arcadia-engine-ranges.mjs', import.meta.url))
const base = 'packs/base/package.json'
const slow = 'examples/ugc/slow/package.json'
const releaseManifest = '.release-please-manifest.json'
const environmentDirectories = ['environment-default', 'environment-training-120', 'environment-random-battle']

const readSource = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('release configuration assigns Arcadia ranges, SDK pins and content versions to their owners', async () => {
  const config = JSON.parse(await readSource('.github/release-please-config.json'))
  const client = config.packages['.']
  const content = config.packages.packs
  const contentManifests = [
    'base/package.json',
    ...environmentDirectories.map(directory => `${directory}/package.json`),
  ]
  const managedManifests = [slow, ...contentManifests.map(path => `packs/${path}`)]
  assert.ok(client['exclude-paths'].includes('packs/**'))
  assert.deepEqual(
    client['extra-files'].filter(({ path }) => managedManifests.includes(path.replace(/^\//, ''))),
    [
      {
        type: 'json',
        path: slow,
        jsonpath: "$.devDependencies[?(@property.startsWith('@arcadia-eternity/'))]",
      },
      { type: 'generic', path: base },
      { type: 'generic', path: slow },
    ],
  )
  assert.deepEqual(
    content['extra-files'].filter(({ path }) =>
      managedManifests.includes(path.startsWith('/') ? path.slice(1) : `packs/${path}`),
    ),
    contentManifests.map(path => ({ type: 'json', path, jsonpath: '$.version' })),
  )
})

for (const path of [base, slow]) {
  test(`release markers in ${path} cover only the major-aligned Arcadia range`, async () => {
    const source = await readSource(path)
    const manifest = JSON.parse(source)
    const start = 'x-release-please-start-major'
    const end = 'x-release-please-end'
    const range = manifest.engines.arcadia
    const markerLines = source.split('\n').filter(line => line.includes('x-release-please-'))

    if (!/^\^\d+\.0\.0$/.test(range)) {
      assert.deepEqual(markerLines, [], 'Manually maintained ranges must opt out of Release Please updates')
      return
    }

    assert.equal(manifest[start], true)
    assert.equal(manifest[end], true)
    assert.deepEqual(markerLines, [`  "${start}": true,`, `  "${end}": true`])
    assert.ok(
      source.includes(`  "${start}": true,\n  "engines": {\n    "arcadia": "${range}"\n  },\n  "${end}": true`),
      'Only engines.arcadia should be inside the Release Please block',
    )
  })
}

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-engine-ranges-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

async function writeManifests(directory, manifests) {
  await Promise.all(
    manifests.map(async ([relativePath, manifest]) => {
      const path = join(directory, relativePath)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, JSON.stringify(manifest))
    }),
  )
}

function runGuard(directory, ...args) {
  const result = spawnSync(process.execPath, [script, directory, ...args], { encoding: 'utf8' })
  assert.ifError(result.error)
  return result
}

async function runCheck(t, version, baseEngines, slowEngines) {
  const directory = await temporaryDirectory(t)
  await writeManifests(directory, [
    ['package.json', { version }],
    [base, { engines: baseEngines }],
    [slow, { engines: slowEngines }],
  ])
  return runGuard(directory)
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

const publishedClient = '5.9.0'
const publishedContent = '5.2.1'
const taggedBase = `refs/tags/data-pack-base-v${publishedContent}:${base}`

async function runReleaseCheck(
  t,
  {
    client = publishedClient,
    content = publishedContent,
    range = '^5.0.0',
    tagRange,
    taggedContent = publishedContent,
    tagVersion = taggedContent,
    baseVersion = content,
    presetRange = range,
    presetVersion = content,
    taggedPresetVersion = taggedContent,
    rootVersion = client,
  } = {},
) {
  const directory = await temporaryDirectory(t)
  const git = (...args) => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim()
  const basePackage = (version, arcadia) => ({
    name: '@arcadia-eternity/data-pack-base',
    version,
    engines: { arcadia },
  })
  const presets = version =>
    environmentDirectories.map(directory => [
      `packs/${directory}/package.json`,
      { name: `@arcadia-eternity/${directory}`, version, engines: { arcadia: presetRange } },
    ])
  git('init', '--quiet')
  await writeManifests(directory, [
    [releaseManifest, { '.': publishedClient, packs: publishedContent }],
    [base, basePackage(tagVersion, tagRange)],
    ...presets(taggedPresetVersion),
  ])
  git('add', '.')
  git('-c', 'user.name=Release test', '-c', 'user.email=release@example.test', 'commit', '-qm', 'PR base')
  const baseCommit = git('rev-parse', 'HEAD')
  if (tagRange !== undefined) git('tag', `data-pack-base-v${taggedContent}`)
  const candidateBase = basePackage(baseVersion, range)
  await writeManifests(directory, [
    [releaseManifest, { '.': client, packs: content }],
    ['package.json', { version: rootVersion }],
    [base, candidateBase],
    [slow, { engines: { arcadia: range } }],
    ...presets(presetVersion),
  ])
  const result = runGuard(directory, baseCommit)
  assert.deepEqual(JSON.parse(await readFile(join(directory, base), 'utf8')), candidateBase)
  return result
}

test('ordinary development keeps checking workspace ranges without a published tag', async t => {
  const result = await runReleaseCheck(t)
  assert.equal(result.status, 0, result.stderr)
  assert.doesNotMatch(result.stdout, /Production base/)
})

for (const [client, range, tagRange] of [
  ['5.10.0', '^5.0.0', '^5.0.0'],
  ['6.0.0', '^6.0.0', '^5.0.0 || ^6.0.0'],
]) {
  test(`client-only ${client} accepts the compatible tagged base`, async t => {
    const result = await runReleaseCheck(t, { client, range, tagRange })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(`Production base data-pack-base-v5.2.1: Arcadia ${client} satisfies ${tagRange}`))
  })
}

for (const [client, range, tagRange] of [
  ['5.10.0', '^5.0.0', '^5.11.0'],
  ['6.0.0', '^6.0.0', '^5.0.0'],
]) {
  test(`client-only ${client} rejects an incompatible tagged base even when workspace ranges pass`, async t => {
    const result = await runReleaseCheck(t, { client, range, tagRange })
    assert.equal(result.status, 1)
    assert.equal(result.stderr.trim(), `${taggedBase} requires Arcadia ${tagRange}, release client is ${client}`)
  })
}

for (const [label, client, range] of [
  ['joint', '6.0.0', '^6.0.0'],
  ['content-only', publishedClient, '^5.0.0'],
]) {
  test(`${label} release checks the proposed base without its future tag`, async t => {
    const result = await runReleaseCheck(t, { client, content: '5.2.2', range })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(`Production base data-pack-base-v5.2.2: Arcadia ${client} satisfies ${range}`))
  })
}

test('rejects a candidate base package version that disagrees with the content release manifest', async t => {
  const result = await runReleaseCheck(t, { content: '5.2.2', baseVersion: publishedContent })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), `${base} must declare @arcadia-eternity/data-pack-base@5.2.2`)
})

test('rejects a release with official environment packages left at the previous version', async t => {
  const result = await runReleaseCheck(t, { content: '5.2.2', presetVersion: publishedContent })
  assert.equal(result.status, 1)
  assert.equal(
    result.stderr.trim(),
    'packs/environment-default/package.json must declare @arcadia-eternity/environment-default@5.2.2',
  )
})

test('rejects a client-only release when its tagged environment packages have the wrong version', async t => {
  const result = await runReleaseCheck(t, { client: '5.10.0', tagRange: '^5.0.0', taggedPresetVersion: '5.2.0' })
  assert.equal(result.status, 1)
  assert.equal(
    result.stderr.trim(),
    `refs/tags/data-pack-base-v${publishedContent}:packs/environment-default/package.json must declare @arcadia-eternity/environment-default@${publishedContent}`,
  )
})

test('rejects a new content version when its production tag already exists', async t => {
  const result = await runReleaseCheck(t, {
    client: '6.0.0',
    content: '5.2.2',
    range: '^6.0.0',
    taggedContent: '5.2.2',
    tagRange: '^5.0.0 || ^6.0.0',
  })
  assert.equal(result.status, 1)
  assert.equal(
    result.stderr.trim(),
    `${releaseManifest} proposes content version 5.2.2, but refs/tags/data-pack-base-v5.2.2 already exists`,
  )
})

test('rejects a client package version that disagrees with the release manifest', async t => {
  const result = await runReleaseCheck(t, { client: '5.10.0', rootVersion: publishedClient })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), `package.json version 5.9.0 must match ${releaseManifest} version 5.10.0`)
})

test('rejects a client-only release when its production base tag is missing', async t => {
  const result = await runReleaseCheck(t, { client: '5.10.0' })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), `Cannot read ${taggedBase} from Git`)
})

test('rejects a tagged base package whose version disagrees with its tag', async t => {
  const result = await runReleaseCheck(t, { client: '5.10.0', tagRange: '^5.0.0', tagVersion: '5.2.0' })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), `${taggedBase} must declare @arcadia-eternity/data-pack-base@${publishedContent}`)
})

test('rejects an environment that excludes the release client', async t => {
  const result = await runReleaseCheck(t, { content: '5.2.2', presetRange: '^4.0.0' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /environment-default.*requires Arcadia \^4\.0\.0/)
})
