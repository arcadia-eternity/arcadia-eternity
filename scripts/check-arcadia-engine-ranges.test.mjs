import assert from 'node:assert/strict'
import { sdkPackages } from './release-batch.mjs'
import { assertArcadiaEngineRange, environmentEngineRange } from './check-arcadia-engine-ranges.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-arcadia-engine-ranges.mjs', import.meta.url))
const base = 'packs/base/package.json'
const slow = 'examples/ugc/slow/package.json'
const loader = 'packages/pack-loader/package.json'
const releaseManifest = '.release-please-manifest.json'
const environmentDirectories = ['environment-default', 'environment-training-120', 'environment-random-battle']

const readSource = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('a published environment requires both its own mechanics and its pinned base', () => {
  assert.equal(environmentEngineRange('^7.0.0', '^7.1.0'), '^7.1.0')
  assert.equal(environmentEngineRange('^7.2.0', '^7.1.0'), '^7.2.0')
  const overlap = environmentEngineRange('7.0.0 - 7.3.0 || 7.5.0', '>=7.1.0')
  assertArcadiaEngineRange('7.1.0', overlap, 'environment')
  assertArcadiaEngineRange('7.5.0', overlap, 'environment')
  assert.throws(() => assertArcadiaEngineRange('7.0.1', overlap, 'environment'), /requires Arcadia/)
  assert.throws(() => assertArcadiaEngineRange('7.4.0', overlap, 'environment'), /requires Arcadia/)
})

test('release configuration assigns Arcadia ranges, SDK pins and content versions to their owners', async () => {
  const config = JSON.parse(await readSource('.github/release-please-config.json'))
  const client = config.packages['.']
  const sdk = config.packages.packages
  assert.equal(config['separate-pull-requests'], false)
  // Refresh the shared version manifest after the other PR merges, even with identical notes.
  assert.equal(config['always-update'], true)
  assert.deepEqual(
    Object.keys(config.packages).filter(key => config.packages[key]['separate-pull-requests']),
    ['packages'],
  )
  assert.equal(sdk['make-latest'], false)
  assert.deepEqual(
    Object.keys(config.packages).sort(),
    Object.keys(JSON.parse(await readSource(releaseManifest))).sort(),
  )
  assert.equal(sdk.component, 'content-sdk')
  assert.deepEqual(client['extra-files'], [
    { type: 'json', path: 'packages/web-ui/package.json', jsonpath: '$.version' },
  ])
  for (const directory of ['base', ...environmentDirectories]) {
    const path = 'packs/' + directory
    assert.ok(client['exclude-paths'].includes(path))
    assert.deepEqual(config.packages[path]['extra-files'], [
      { type: 'json', path: 'package.json', jsonpath: '$.version' },
    ])
  }
  assert.ok(sdk['exclude-paths'].includes('packages/web-ui'))
  assert.ok(client['exclude-paths'].includes('packages/pack-loader'))
  assert.ok(
    sdk['extra-files'].some(
      f => f.path === '/' + slow && f.jsonpath === "$.devDependencies[?(@property.startsWith('@arcadia-eternity/'))]",
    ),
  )
})

test('the SDK release covers both public entry points and their workspace dependencies in publish order', async () => {
  const { packages } = JSON.parse(await readSource('.github/release-please-config.json'))
  const sdk = packages.packages
  const published = new Map()
  const scope = '@arcadia-eternity/'
  for (const dir of sdkPackages) {
    const path = 'packages/' + dir
    const pkg = JSON.parse(await readSource(path + '/package.json'))
    assert.ok(packages['.']['exclude-paths'].includes(path))
    assert.ok(!sdk['exclude-paths'].includes(path))
    assert.ok(sdk['extra-files'].some(f => f.path === '/' + path + '/package.json' && f.jsonpath === '$.version'))
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies }).filter(
      name => name.startsWith(scope),
    )
    for (const dep of deps) assert.ok(published.has(dep), pkg.name + ' requires ' + dep)
    published.set(pkg.name, deps)
  }
  const needed = new Set([scope + 'content-sdk', scope + 'protocol'])
  for (const name of needed) for (const dep of published.get(name)) needed.add(dep)
  assert.deepEqual(new Set(published.keys()), needed)
  for (const path of ['battle', 'schema', 'pack-loader', 'content-dev'])
    assert.ok(sdk['exclude-paths'].includes('packages/' + path + '/test'))
})

test('release automation leaves content compatibility declarations alone', async () => {
  const config = JSON.parse(await readSource('.github/release-please-config.json'))
  assert.deepEqual(
    config.packages.packages['extra-files'].filter(entry => entry.path === '/' + loader),
    [{ type: 'json', path: '/' + loader, jsonpath: '$.version' }],
  )
  for (const path of [loader, base, slow, ...environmentDirectories.map(name => `packs/${name}/package.json`)]) {
    assert.doesNotMatch(await readSource(path), /x-release-please-/)
  }
})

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
    [loader, { arcadiaEngineVersion: version }],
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
    assert.equal(result.stderr.trim(), `${path} requires Arcadia ^5.0.0, content engine is 6.0.0`)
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
    engine = client,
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
    [loader, { version: client, arcadiaEngineVersion: engine }],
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
    assert.equal(result.stderr.trim(), `${taggedBase} requires Arcadia ${tagRange}, content engine is ${client}`)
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

test('rejects an environment that excludes the content engine', async t => {
  const result = await runReleaseCheck(t, { content: '5.2.2', presetRange: '^4.0.0' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /environment-default.*requires Arcadia \^4\.0\.0/)
})

test('an app major upgrade keeps the tagged packs when the engine is unchanged', async t => {
  const result = await runReleaseCheck(t, { client: '8.0.0', engine: '7.0.1', range: '^7.0.0', tagRange: '^7.0.1' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Production base .*Arcadia 7\.0\.1 satisfies \^7\.0\.1/)
})

test('an incompatible engine upgrade rejects a previously compatible tag', async t => {
  const result = await runReleaseCheck(t, { client: '7.0.2', engine: '8.0.0', range: '^8.0.0', tagRange: '^7.0.0' })
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), `${taggedBase} requires Arcadia ^7.0.0, content engine is 8.0.0`)
})

test('a missing or invalid engine version never falls back to the client', async t => {
  for (const engine of [null, '7']) {
    const result = await runReleaseCheck(t, { engine })
    assert.equal(result.status, 1)
    assert.equal(result.stderr.trim(), `${loader}: declare a valid arcadiaEngineVersion`)
  }
})
