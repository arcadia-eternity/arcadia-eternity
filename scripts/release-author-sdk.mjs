#!/usr/bin/env node
import { sdkPackages } from './release-batch.mjs'
import { sha256Hex } from '../packages/const/src/sha256.ts'
import { baseVersion, communityDependencies, officialContentDirectories } from './stage-released-base.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertArcadiaEngineRange, environmentEngineRange } from './check-arcadia-engine-ranges.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const registry = 'https://registry.npmjs.org'
const dependencySections = ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies']
// Dependency order; only these packages are part of the author SDK release.
const requested = process.argv[2]
const tagged = ['pack-release', 'publish-release'].includes(requested)
const component = tagged ? process.env.RELEASE_TAG?.split('-v')[0] : undefined
const environments = officialContentDirectories()
  .slice(1)
  .map(path => path.slice('packs/'.length))
if (tagged) assert.ok(['content-sdk', 'data-pack-base', ...environments].includes(component), 'Invalid npm release tag')
const environment = environments.includes(component) ? component : undefined
const combined = requested === 'pack-content'
const contentRelease = combined || !!environment || requested === 'pack-base' || component === 'data-pack-base'
const directories = [...sdkPackages.map(name => `packages/${name}`), 'packs/base']
const workspace = await Promise.all(
  directories.map(async directory => ({
    directory: join(root, directory),
    manifest: JSON.parse(await readFile(join(root, directory, 'package.json'), 'utf8')),
  })),
)
const packages = workspace.filter(
  ({ manifest }) => (manifest.name === '@arcadia-eternity/data-pack-base') === contentRelease,
)
const engineVersion = workspace.find(pkg => pkg.manifest.name === '@arcadia-eternity/pack-loader').manifest
  .arcadiaEngineVersion
const packageNames = new Set(workspace.map(({ manifest }) => manifest.name))
const sdkVersion = workspace.find(pkg => pkg.manifest.name === '@arcadia-eternity/content-sdk').manifest.version
const output = resolve(process.argv[3] ?? join(root, 'dist', 'ugc-release'))
const basePackage = workspace.find(pkg => pkg.manifest.name === '@arcadia-eternity/data-pack-base')
const sdkRange = basePackage.manifest.arcadiaSdkRange
if (environment) packages.length = 0
if (combined || environment) {
  const recipes = environment ? ['packs/' + environment] : officialContentDirectories().slice(1)
  for (const path of recipes) {
    const directory = path.slice('packs/'.length)
    const manifest = JSON.parse(await readFile(join(root, path, 'package.json'), 'utf8'))
    assert.equal(manifest.name, '@arcadia-eternity/' + directory)
    assert.equal(
      manifest.arcadiaEnvironment.id,
      directory === 'environment-default' ? 'builtin-server' : directory.slice('environment-'.length),
    )
    packageNames.add(manifest.name)
    packages.push({
      presetId: manifest.arcadiaEnvironment.id,
      manifest: {
        ...manifest,
        description: manifest.arcadiaEnvironment.name,
        repository: { ...basePackage.manifest.repository, directory: path },
        publishConfig: basePackage.manifest.publishConfig,
        engines: { ...manifest.engines },
        dependencies: {
          ...communityDependencies(manifest),
          [basePackage.manifest.name]: baseVersion(manifest),
        },
      },
    })
  }
}

const version = environment ? packages[0].manifest.version : contentRelease ? basePackage.manifest.version : sdkVersion
if (tagged) assert.equal(process.env.RELEASE_TAG, component + '-v' + version)

async function packPreset(manifest) {
  const stage = await mkdtemp(join(tmpdir(), 'arcadia-environment-release-'))
  try {
    await Promise.all([
      writeFile(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n'),
      copyFile(join(basePackage.directory, 'LICENSE'), join(stage, 'LICENSE')),
    ])
    run('npm', ['pack', '--ignore-scripts', '--offline', '--pack-destination', output], stage)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

async function packBase(directory, filename) {
  const stage = await mkdtemp(join(tmpdir(), 'arcadia-base-release-'))
  try {
    // pnpm resolves workspace/catalog specs, but can insert dependency keys in completion order.
    run('pnpm', ['pack', '--pack-destination', stage], directory)
    run('tar', ['-xzf', join(stage, filename)], stage)
    const packed = join(stage, 'package')
    const path = join(packed, 'package.json')
    const manifest = JSON.parse(await readFile(path, 'utf8'))
    // Installed copies never build; Git consumers would otherwise install devDependencies and run build.
    assert.match(sdkRange, /^\^\d+\.\d+\.\d+$/)
    for (const name of ['@arcadia-eternity/battle', '@arcadia-eternity/const']) {
      assert.equal(manifest.dependencies[name], sdkVersion)
      manifest.dependencies[name] = sdkRange
    }
    delete manifest.scripts
    delete manifest.devDependencies
    for (const section of dependencySections) {
      const deps = manifest[section]
      if (deps)
        manifest[section] = Object.fromEntries(
          Object.keys(deps)
            .sort()
            .map(name => [name, deps[name]]),
        )
    }
    await writeFile(path, JSON.stringify(manifest, null, 2) + '\n')
    run('npm', ['pack', '--ignore-scripts', '--offline', '--pack-destination', output], packed)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

function run(command, args, cwd, capture = false) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  return execFileSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
    maxBuffer: 32 * 1024 * 1024,
  })
}

function paths(value) {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(paths)
  return []
}

function archiveName(name, packageVersion) {
  return `${name.slice(1).replace('/', '-')}-${packageVersion}.tgz`
}

async function readRelease() {
  const release = JSON.parse(await readFile(join(output, 'release.json'), 'utf8'))
  assert.equal(release.version, version)
  assert.equal(release.registry, registry)
  assert.equal(release.tag, 'latest')
  assert.deepEqual(
    release.packages.map(pkg => [pkg.name, pkg.version, pkg.filename]),
    packages.map(({ manifest }) => [manifest.name, manifest.version, archiveName(manifest.name, manifest.version)]),
  )
  for (const pkg of release.packages) {
    const bytes = await readFile(join(output, pkg.filename))
    assert.equal(`sha512-${createHash('sha512').update(bytes).digest('base64')}`, pkg.integrity)
    assert.equal(sha256Hex(bytes), pkg.sha256)
  }
  return release
}

async function validateRecipe(directory, doc) {
  const { prepareRulesForContent } = await import('@arcadia-eternity/content-sdk/environment-rules')
  if (Object.keys(doc.packages).length === 1) {
    const { data } = JSON.parse(await readFile(join(directory, 'dist/content.json'), 'utf8'))
    prepareRulesForContent(doc.rules, data)
    return
  }
  const { matchesShippedRecipe, prepareShippedEnvironment } = await import('@arcadia-eternity/pack-loader/node')
  assert.ok(await matchesShippedRecipe(doc), 'Unapproved official recipe: ' + doc.id)
  const prepared = await prepareShippedEnvironment(directory, doc.packages)
  try {
    assert.ok(prepared.verifiedShippedBase)
    prepareRulesForContent(doc.rules, prepared.data)
  } finally {
    await prepared.dispose()
  }
}

if (['pack', 'pack-base', 'pack-content', 'pack-release'].includes(requested)) {
  for (const { manifest } of packages) {
    if (!combined || manifest.name === basePackage.manifest.name)
      assert.equal(manifest.version, version, `${manifest.name}: expected release version ${version}`)
    assert.notEqual(manifest.private, true)
    assert.deepEqual(manifest.publishConfig, { registry, access: 'public' })
  }
  if (!contentRelease)
    for (const path of ['packages/content-dev/template/package.json', 'examples/ugc/slow/package.json']) {
      const manifest = JSON.parse(await readFile(join(root, path), 'utf8'))
      for (const [name, spec] of Object.entries(manifest.devDependencies))
        if (packageNames.has(name)) assert.equal(spec, sdkVersion, `${path}: incorrect ${name} pin`)
    }
  await mkdir(output, { recursive: true })
  const records = []
  for (const { manifest, presetId } of packages) {
    if (!presetId) continue
    const pin = manifest.dependencies[basePackage.manifest.name]
    const setBaseRange = base => {
      manifest.engines.arcadia = environmentEngineRange(manifest.engines.arcadia ?? '*', base.engines.arcadia)
    }
    if (combined && pin === basePackage.manifest.version) {
      setBaseRange(basePackage.manifest)
      continue
    }
    // Validate against the exact published base, even when main already has newer content.
    const temp = await mkdtemp(join(tmpdir(), 'arcadia-released-base-'))
    try {
      const archive = archiveName(basePackage.manifest.name, pin)
      if (process.env.RELEASE_BASE_ARCHIVE && environment) {
        assert.equal(pin, basePackage.manifest.version)
        await copyFile(process.env.RELEASE_BASE_ARCHIVE, join(temp, archive))
      } else
        run('npm', ['pack', basePackage.manifest.name + '@' + pin, '--ignore-scripts', '--registry', registry], temp)
      run('tar', ['-xzf', archive], temp)
      const directory = join(temp, 'package')
      const base = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      assert.equal(base.name, basePackage.manifest.name)
      assert.equal(base.version, pin)
      assertArcadiaEngineRange(engineVersion, base.engines?.arcadia, base.name)
      setBaseRange(base)
      await validateRecipe(directory, { ...manifest.arcadiaEnvironment, packages: manifest.dependencies })
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }
  if (combined) {
    const { readOfficialEnvironments } = await import('@arcadia-eternity/content-sdk/management-workspace')
    const catalog = await readOfficialEnvironments(basePackage.directory, specifier => {
      const [, name, file] = specifier.match(/^@arcadia-eternity\/([^/]+)\/(.+)$/) ?? []
      if (!name || !file) throw new Error(`Unsupported official environment package path: ${specifier}`)
      const directory = name === 'data-pack-base' ? 'base' : name
      return join(root, 'packs', directory, file)
    })
    assert.deepEqual(
      catalog.environments,
      packages
        .filter(pkg => pkg.presetId)
        .map(({ manifest }) => ({
          ...manifest.arcadiaEnvironment,
          packages: { ...manifest.dependencies, [basePackage.manifest.name]: basePackage.manifest.version },
        })),
    )
    for (const doc of catalog.environments) await validateRecipe(basePackage.directory, doc)
  }
  for (const { directory, manifest, presetId } of packages) {
    const filename = archiveName(manifest.name, manifest.version)
    if (presetId) await packPreset(manifest)
    else if (contentRelease) await packBase(directory, filename)
    else run('pnpm', ['pack', '--pack-destination', output], directory)
    const archive = join(output, filename)
    const files = run('tar', ['-tzf', archive], root, true).trim().split('\n')
    const packed = JSON.parse(run('tar', ['-xOzf', archive, 'package/package.json'], root, true))
    assert.ok(files.includes('package/LICENSE'), `${manifest.name}: license missing`)
    assert.equal(packed.name, manifest.name)
    assert.equal(packed.version, manifest.version)
    for (const section of dependencySections) {
      for (const [name, spec] of Object.entries(packed[section] ?? {})) {
        assert.ok(!/^(workspace:|catalog:|file:|link:)/.test(spec), `${name}: unresolved ${spec}`)
        if (name.startsWith('@arcadia-eternity/')) {
          if (presetId && section === 'dependencies') {
            assert.equal(spec, manifest.dependencies[name])
            continue
          }
          assert.ok(packageNames.has(name), `Unreleased dependency: ${name}`)
          assert.equal(
            spec,
            name === basePackage.manifest.name
              ? basePackage.manifest.version
              : packageNames.has(name) && name.startsWith('@arcadia-eternity/environment-')
                ? spec
                : packed.name === basePackage.manifest.name
                  ? sdkRange
                  : sdkVersion,
            `${name}: incorrect release dependency`,
          )
        }
      }
    }
    for (const entry of paths([packed.main, packed.types, packed.bin, packed.exports])) {
      assert.ok(files.includes(`package/${entry.replace(/^\.\//, '')}`), `${manifest.name}: missing ${entry}`)
    }
    if (packed.arcadia)
      for (const field of ['content', 'presentation', 'effectArtifact', 'catalog'])
        if (packed.arcadia[field])
          assert.ok(files.includes(`package/${packed.arcadia[field]}`), `${packed.name}: missing ${field} artifact`)
    if (presetId) {
      assert.deepEqual(packed.arcadiaEnvironment, manifest.arcadiaEnvironment)
      assert.deepEqual(packed.dependencies, manifest.dependencies)
      assert.deepEqual(packed.engines, manifest.engines)
      assertArcadiaEngineRange(engineVersion, packed.engines?.arcadia, packed.name)
      assert.deepEqual(files.sort(), ['package/LICENSE', 'package/package.json'])
    }
    if (manifest.name === '@arcadia-eternity/data-pack-base') {
      assert.equal(packed.arcadiaEnvironments, undefined)
      assert.equal(packed.arcadiaEnvironment, undefined)
      assert.ok(!Object.keys(packed.dependencies ?? {}).some(name => name.startsWith('@arcadia-eternity/environment-')))
      assert.equal(packed.arcadia.environments, undefined)
      assert.ok(
        !files.some(file => /^package\/(?:dist\/)?environment\//.test(file)),
        'base pack includes environment definitions',
      )
      assertArcadiaEngineRange(engineVersion, packed.engines?.arcadia, 'base pack')
      assert.equal(packed.scripts, undefined, 'base pack: publish without scripts')
      assert.equal(packed.devDependencies, undefined, 'base pack: publish without devDependencies')
      assert.deepEqual(
        files.filter(file => /\.(?:tsbuildinfo|d\.ts\.map)$/.test(file)),
        [],
        'base pack: build caches and declaration maps must not be published',
      )
      assert.equal(packed.arcadiaEternityPack, 'dist/pack.json')
      assert.ok(files.includes('package/dist/pack.json'), 'base pack: missing compiled manifest')
      for (const cover of ['workshop-cover.png', 'workshop-cover-thumb.png'])
        assert.ok(files.includes(`package/${cover}`), `base pack: missing ${cover}`)
      assert.deepEqual(
        files.filter(file => /^package\/(?:data|locales|src)\//.test(file) || file === 'package/pack.json'),
        [],
        'base pack: authoring sources must not be published',
      )
      assert.deepEqual(
        files.filter(file => /\.ya?ml$/i.test(file)),
        [],
        'base pack: YAML files must not be published',
      )
    }
    if (manifest.name === '@arcadia-eternity/content-sdk') {
      for (const file of [
        'SKILL.md',
        'references/project-conventions.md',
        'references/mechanics-and-validation.md',
        'references/testing.md',
      ])
        assert.ok(
          files.includes(`package/dist/template/skills/seer2-recreate-pet/${file}`),
          `${manifest.name}: missing recreation skill ${file}`,
        )
    }
    if (manifest.name.endsWith('/battle')) {
      assert.ok(files.includes('package/dist/THIRD_PARTY_NOTICES.md'))
      assert.ok(files.includes('package/dist/environment-build.json'))
      assert.ok(files.includes('package/dist/environment-runtime.mjs'))
    }
    records.push({
      name: manifest.name,
      version: manifest.version,
      filename,
      integrity: `sha512-${createHash('sha512')
        .update(await readFile(archive))
        .digest('base64')}`,
      sha256: sha256Hex(await readFile(archive)),
    })
  }
  const build = JSON.parse(await readFile(join(root, 'packages/battle/dist/environment-build.json'), 'utf8'))
  await writeFile(
    join(output, 'release.json'),
    JSON.stringify({ version, registry, tag: 'latest', build, packages: records }, null, 2) + '\n',
  )
  console.log(`Packed ${records.length} UGC packages at ${output}`)
} else if (requested === 'publish-release') {
  const release = await readRelease()
  assert.equal(run('npm', ['config', 'get', 'tag'], root, true).trim(), release.tag)
  // Inspect all existing versions before uploading anything. A retry can reuse the verified archives.
  const unpublished = []
  for (const pkg of release.packages) {
    const url = `${registry}/${encodeURIComponent(pkg.name)}/${pkg.version}`
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
    if (response.status === 404) {
      unpublished.push(pkg)
      continue
    }
    assert.ok(response.ok, `${pkg.name}: registry returned HTTP ${response.status}`)
    const { dist } = await response.json()
    assert.equal(dist?.integrity, pkg.integrity, `${pkg.name}@${pkg.version}: registry already has different bytes`)
    console.log(`Already published: ${pkg.name}@${pkg.version}`)
  }
  // The implicit latest tag lets npm reject a manual replay older than a published stable release.
  for (const pkg of unpublished) {
    run(
      'npm',
      ['publish', join(output, pkg.filename), '--ignore-scripts', '--registry', registry, '--access', 'public'],
      root,
    )
  }
} else {
  throw new Error(
    'Usage: node scripts/release-author-sdk.mjs <pack|pack-base|pack-content|pack-release|publish-release> [output-directory]',
  )
}
