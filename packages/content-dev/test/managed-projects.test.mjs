import { satisfies } from 'semver'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ContentWorkspace } from '../src/content-workspace.ts'
import { ManagedProjects } from '../src/managed-projects.ts'
import { selectServerBase, selectServerBaseInRange } from '../src/package-updates.ts'
import {
  catalogMaterialDigest,
  inspectNpmProject,
  withShippedEnvironmentProject,
} from '@arcadia-eternity/pack-loader/node'

const document = { schemaVersion: 1, id: 'main', name: 'Main', packages: {}, sources: [] }
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'managed-projects-'))
  const workspace = await ContentWorkspace.open(join(root, 'workspace'))
  const projects = new ManagedProjects(join(root, 'projects'), { offline: true, ...options })
  t.after(async () => {
    await projects.close()
    await workspace.close()
    await rm(root, { recursive: true, force: true })
  })
  return { root, workspace, projects }
}
async function noPackages({ directory }) {
  await inspectNpmProject(directory)
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  assert.deepEqual(manifest.dependencies, {})
  return { contentRevision: 'empty', packages: [] }
}

test('content acquisition requires its own permission, independent of execution policy', async t => {
  const { workspace, projects } = await fixture(t, { allowThirdPartyExecution: true })
  const draft = await workspace.saveDraft({
    document: { ...document, packages: { example: '1.0.0' } },
    expectedRevision: null,
  })
  await assert.rejects(
    projects.prepareEnvironment(workspace, { environmentId: 'main', expectedRevision: draft.revision }, noPackages),
    { code: 'THIRD_PARTY_CONTENT_NOT_AUTHORIZED' },
  )
  assert.deepEqual(await workspace.listInstallations(), [])
})

test('unregistered sources and registry-protocol injection fail before package installation', async t => {
  const { workspace, projects } = await fixture(t, { allowThirdPartyContent: true })
  let draft = await workspace.saveDraft({ document: { ...document, sources: ['missing'] }, expectedRevision: null })
  await assert.rejects(
    projects.prepareEnvironment(workspace, { environmentId: 'main', expectedRevision: draft.revision }, noPackages),
    { code: 'INSTALL_SOURCE_NOT_REGISTERED' },
  )
  for (const spec of ['github:malicious', 'git+https://github.com/a/b.git#main', 'git+ssh://git@github.com/a/b.git'])
    await assert.rejects(
      workspace.saveDraft({
        document: { ...document, packages: { example: spec } },
        expectedRevision: draft.revision,
      }),
      { code: 'ENVIRONMENT_INVALID' },
    )
  assert.deepEqual(await workspace.listInstallations(), [])
})

test('empty environment resolves a real standard npm lock offline and cleans staging', async t => {
  const { root, workspace, projects } = await fixture(t)
  const draft = await workspace.saveDraft({ document, expectedRevision: null })
  const version = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'main', expectedRevision: draft.revision },
    noPackages,
  )
  assert.equal(version.status, 'ready')
  const lock = JSON.parse(await readFile(join(version.directory, 'package-lock.json'), 'utf8'))
  assert.equal(lock.lockfileVersion, 3)
  assert.deepEqual(await readdir(join(root, 'projects/staging')), [])
})

test('a fresh offline copy of the shipped environment accepts an extra package without changing its registry pins', async t => {
  const base = '@arcadia-eternity/data-pack-base'
  const bundledPackageRoot = fileURLToPath(new URL('../../../packs/base/', import.meta.url))
  const recipe = JSON.parse(await readFile(new URL('../../../packs/environment-default/package.json', import.meta.url)))
  const packages = { ...recipe.dependencies, [base]: recipe.dependencies[base].replace(/^workspace:/, '') }
  const directory = await mkdtemp(join(tmpdir(), 'local-addition-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name: 'extra', version: '1.0.0', dependencies: { [base]: packages[base] } }),
  )
  const { projects } = await fixture(t, {
    bundledPackageRoot,
    allowThirdPartyContent: true,
    sources: { extra: { kind: 'directory', directory } },
  })
  await withShippedEnvironmentProject(
    bundledPackageRoot,
    async projectDirectory => {
      const pins = async dir => JSON.parse(await readFile(join(dir, 'package-lock.json'))).packages
      const before = await pins(projectDirectory)
      await projects.prepareProject({ ...document, packages, sources: ['extra'] }, { projectDirectory }, async dir => {
        const after = await pins(dir)
        assert.equal(after['node_modules/extra'].version, '1.0.0')
        for (const name of Object.keys(packages)) {
          if (name === base) continue
          const path = 'node_modules/' + name
          assert.equal(after[path].integrity, before[path].integrity)
          assert.equal(after[path].resolved, before[path].resolved)
          await access(join(dir, path, 'package.json'))
        }
      })
      assert.deepEqual(await pins(projectDirectory), before)
    },
    packages,
  )
})

test('host registered built sources install without lifecycle or module execution and freeze independent materials', async t => {
  const root = await mkdtemp(join(tmpdir(), 'managed-source-fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'built')
  await mkdir(source)
  await writeFile(
    join(source, 'package.json'),
    JSON.stringify({
      name: 'sample',
      version: '1.0.0',
      files: ['package.json', 'index.js', 'content.json'],
      scripts: {
        prepare: 'node -e "throw new Error(\'prepare must never run\')"',
        prepack: 'node -e "throw new Error(\'prepack must never run\')"',
        postinstall: "node -e \"require('fs').writeFileSync('executed','bad')\"",
      },
    }),
  )
  await writeFile(join(source, 'index.js'), 'throw new Error("module must never execute")')
  await writeFile(join(source, 'content.json'), '{"power":40}')
  const { workspace, projects } = await fixture(t, {
    allowThirdPartyContent: true,
    allowThirdPartyExecution: false,
    sources: { sample: { kind: 'directory', directory: source } },
  })
  const draft = await workspace.saveDraft({ document: { ...document, sources: ['sample'] }, expectedRevision: null })
  const stages = []
  let beforeCommit = false
  const validate = async ({ directory }) => {
    await inspectNpmProject(directory)
    const packageDirectory = join(directory, 'node_modules/sample')
    await assert.rejects(access(join(packageDirectory, 'executed')), { code: 'ENOENT' })
    assert.equal(JSON.parse(await readFile(join(packageDirectory, 'content.json'), 'utf8')).power, 40)
    return { contentRevision: 'sample:40', packages: [{ name: 'sample', version: '1.0.0' }] }
  }
  const version = await projects.prepareEnvironment(
    workspace,
    {
      environmentId: 'main',
      expectedRevision: draft.revision,
      onProgress: progress => stages.push(progress.stage),
      beforeCommit: async () => {
        beforeCommit = true
      },
    },
    validate,
  )
  assert.equal(beforeCommit, true)
  assert.deepEqual(stages, [
    'resolving',
    'acquiring',
    'installing',
    'verifying',
    'preparing',
    'preparing',
    'committing',
  ])
  await writeFile(join(source, 'content.json'), '{"power":99}')
  assert.equal(
    JSON.parse(await readFile(join(version.directory, 'node_modules/sample/content.json'), 'utf8')).power,
    40,
  )
  const lock = JSON.parse(await readFile(join(version.directory, 'package-lock.json'), 'utf8'))
  assert.match(lock.packages['node_modules/sample'].resolved, /^file:candidates\/source-0-[a-f0-9]{64}\.tgz$/)
})

test('source dependencies cannot request arbitrary host files or Git commands through npm', async t => {
  const root = await mkdtemp(join(tmpdir(), 'managed-unsafe-source-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'sample',
      version: '1.0.0',
      dependencies: { stolen: 'file:/tmp/private-package' },
    }),
  )
  const { workspace, projects } = await fixture(t, {
    allowThirdPartyContent: true,
    sources: { sample: { kind: 'directory', directory: root } },
  })
  const draft = await workspace.saveDraft({ document: { ...document, sources: ['sample'] }, expectedRevision: null })
  await assert.rejects(
    projects.prepareEnvironment(workspace, { environmentId: 'main', expectedRevision: draft.revision }, noPackages),
    { code: 'INSTALL_DEPENDENCY_SOURCE_FORBIDDEN' },
  )
  assert.deepEqual(await workspace.listInstallations(), [])
})

test('stale, cancelled and closed requests never produce ready artifacts', async t => {
  const { workspace, projects } = await fixture(t)
  const draft = await workspace.saveDraft({ document, expectedRevision: null })
  await assert.rejects(
    projects.prepareEnvironment(workspace, { environmentId: 'main', expectedRevision: 'old' }, noPackages),
    { code: 'REVISION_CONFLICT' },
  )
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    projects.prepareEnvironment(
      workspace,
      { environmentId: 'main', expectedRevision: draft.revision, signal: controller.signal },
      noPackages,
    ),
    { name: 'AbortError' },
  )
  await projects.close()
  await assert.rejects(
    projects.prepareEnvironment(workspace, { environmentId: 'main', expectedRevision: draft.revision }, noPackages),
    { code: 'INSTALLER_CLOSED' },
  )
  assert.deepEqual(await workspace.listInstallations(), [])
})

test('host registry and resource bounds reject unsafe configuration', () => {
  assert.throws(() => new ManagedProjects('/tmp/unused', { registry: 'http://example.com/' }), {
    code: 'INSTALL_REGISTRY_INVALID',
  })
  assert.throws(() => new ManagedProjects('/tmp/unused', { registry: 'https://secret:token@example.com/' }), {
    code: 'INSTALL_REGISTRY_INVALID',
  })
  assert.throws(() => new ManagedProjects('/tmp/unused', { maxConcurrent: 0 }), { code: 'INSTALL_LIMIT_INVALID' })
})

test('shared peer ranges resolve once and an incompatible upgrade preserves existing fixed installations', async t => {
  const sourceRoot = await mkdtemp(join(tmpdir(), 'shared-peers-'))
  t.after(() => rm(sourceRoot, { recursive: true, force: true }))
  const sources = {}
  for (const [name, version, range] of [
    ['nature', '1.6.3', null],
    ['forest', '1.0.0', '^1'],
    ['arena', '1.0.0', '>=1.5 <2'],
  ]) {
    const directory = join(sourceRoot, name)
    await mkdir(directory)
    await writeFile(
      join(directory, 'package.json'),
      JSON.stringify({
        name,
        version,
        ...(range ? { peerDependencies: { nature: range } } : {}),
        arcadia: { formatVersion: 1, projectId: name, namespace: name, content: 'content.json' },
      }),
    )
    await writeFile(
      join(directory, 'content.json'),
      JSON.stringify({ data: { species: [], skills: [], marks: [], behaviors: [] } }),
    )
    sources[name] = { kind: 'directory', directory }
  }
  const { workspace, projects } = await fixture(t, { allowThirdPartyContent: true, sources })
  const draft = await workspace.saveDraft({
    document: { ...document, sources: Object.keys(sources) },
    expectedRevision: null,
  })
  const validate = async ({ directory }) => {
    const inspection = await inspectNpmProject(directory)
    return {
      contentRevision: inspection.digest,
      packages: inspection.packages.map(({ name, version }) => ({ name, version })),
    }
  }
  const version = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'main', expectedRevision: draft.revision },
    validate,
  )
  assert.equal(version.members.filter(member => member.name === 'nature').length, 1)
  assert.deepEqual(version.members.find(member => member.name === 'nature').requiredBy, ['arena', 'forest'])
  const file = join(sourceRoot, 'arena/package.json')
  const manifest = JSON.parse(await readFile(file, 'utf8'))
  manifest.peerDependencies.nature = '^2'
  await writeFile(file, JSON.stringify(manifest))
  await assert.rejects(
    projects.prepareEnvironment(
      workspace,
      { environmentId: 'main', expectedRevision: (await workspace.getDraft('main')).revision },
      validate,
    ),
    { code: 'ENVIRONMENT_DEPENDENCY_CONFLICT' },
  )
  assert.deepEqual(
    (await workspace.listInstallations()).map(item => item.installationId),
    [version.installationId],
  )
  assert.equal((await workspace.getDraft('main')).revision, version.draftRevision)
})

test('apply creates a complete environment atomically and keeps failed edits out of package.json', async t => {
  const { workspace, projects } = await fixture(t)
  const installed = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'main', document, expectedRevision: null },
    noPackages,
  )
  const original = await workspace.getDraft('main')
  await assert.rejects(
    projects.prepareEnvironment(
      workspace,
      {
        environmentId: 'main',
        document: { ...original.document, name: 'Rejected' },
        expectedRevision: original.revision,
      },
      async () => {
        throw new Error('invalid content')
      },
    ),
    { code: 'ENVIRONMENT_INSTALL_FAILED' },
  )
  assert.deepEqual(await workspace.getDraft('main'), original)
  assert.equal((await workspace.getInstallation('main')).createdAt, installed.createdAt)
})

test('bundled base applies locally with an unreachable registry and no third-party permission', async t => {
  const bundledPackageRoot = fileURLToPath(new URL('../../../packs/base/', import.meta.url))
  const base = JSON.parse(await readFile(join(bundledPackageRoot, 'package.json'), 'utf8'))
  for (const mixed of [false, true]) {
    const source = await mkdtemp(join(tmpdir(), 'local-helper-'))
    t.after(() => rm(source, { recursive: true, force: true }))
    await writeFile(
      join(source, 'package.json'),
      JSON.stringify({ name: 'helper', version: '1.0.0', peerDependencies: { [base.name]: '*' } }),
    )
    const { workspace, projects } = await fixture(t, {
      bundledPackageRoot,
      registry: 'https://127.0.0.1:1',
      offline: false,
      allowThirdPartyContent: mixed,
      sources: { helper: { kind: 'directory', directory: source } },
    })
    const installed = await projects.prepareEnvironment(
      workspace,
      {
        environmentId: 'main',
        document: { ...document, packages: { [base.name]: base.version }, sources: mixed ? ['helper'] : [] },
        expectedRevision: null,
      },
      async () => ({ contentRevision: 'local-base', packages: [] }),
    )
    const actual = JSON.parse(
      await readFile(join(installed.directory, 'node_modules', base.name, 'package.json'), 'utf8'),
    )
    assert.equal(actual.version, base.version)
    const draft = await workspace.getDraft('main')
    await projects.prepareEnvironment(
      workspace,
      { environmentId: 'main', document: draft.document, expectedRevision: draft.revision },
      async () => ({ contentRevision: 'again', packages: [] }),
    )
  }
})

test('a missing bundled base never falls back to the registry', async t => {
  const { workspace, projects } = await fixture(t, {
    offline: false,
    allowThirdPartyContent: true,
    registry: 'https://127.0.0.1:1',
  })
  await assert.rejects(
    projects.prepareEnvironment(
      workspace,
      {
        environmentId: 'main',
        document: { ...document, packages: { '@arcadia-eternity/data-pack-base': '*' } },
        expectedRevision: null,
      },
      noPackages,
    ),
    { code: 'BUNDLED_PACKAGE_UNAVAILABLE' },
  )
  assert.deepEqual(await workspace.listDrafts(), [])
})

test('a base-only update keeps the installed Git package when its repository is no longer available', async t => {
  const bundledPackageRoot = fileURLToPath(new URL('../../../packs/base/', import.meta.url))
  const { name, version } = JSON.parse(await readFile(join(bundledPackageRoot, 'package.json')))
  const { workspace, projects, root } = await fixture(t, {
    bundledPackageRoot,
    offline: false,
    allowThirdPartyContent: true,
    registry: 'https://127.0.0.1:1',
  })
  const directory = join(root, 'old')
  const dependencies = { [name]: '*', sample: 'git+https://example.invalid/demo/sample.git#semver:^1' }
  const resolved = 'git+https://example.invalid/demo/sample.git#' + 'a'.repeat(40)
  const packages = { '': { name: 'example', dependencies } }
  for (const member of [name, 'sample']) {
    const path = 'node_modules/' + member
    const manifest = { name: member, version: '1.0.0', ...(member === 'sample' && { dependencies: { [name]: '*' } }) }
    await mkdir(join(directory, path), { recursive: true })
    await writeFile(join(directory, path, 'package.json'), JSON.stringify(manifest))
    packages[path] = { ...manifest, ...(member === 'sample' && { resolved }) }
  }
  await writeFile(join(directory, 'package.json'), JSON.stringify(packages['']))
  await writeFile(join(directory, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages }))
  const validate = async () => ({ contentRevision: 'test', packages: [] })
  const installed = await workspace.prepareEnvironment(
    {
      environmentId: 'main',
      expectedRevision: null,
      document: { ...document, packages: dependencies },
      projectDirectory: directory,
    },
    validate,
  )
  const input = { environmentId: 'main', expectedRevision: installed.draftRevision }
  const { updatePreview } = await projects.prepareEnvironment(
    workspace,
    {
      ...input,
      dependencyUpdate: { versions: { [name]: version } },
    },
    validate,
  )
  assert.deepEqual(updatePreview.changes, [{ name, before: '1.0.0', after: version }])
  await projects.prepareEnvironment(workspace, { ...input, dependencyUpdate: { token: updatePreview.token } }, validate)
  const lock = JSON.parse(await readFile(join(workspace.root, 'environments/main/package-lock.json')))
  assert.equal(lock.packages['node_modules/sample'].resolved, resolved)
  assert.deepEqual((await workspace.getDraft('main')).document.packages, dependencies)
})

test('offline base ranges skip unusable releases without relaxing pins or changing startup', async t => {
  const root = await mkdtemp(join(tmpdir(), 'offline-base-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const name = '@arcadia-eternity/data-pack-base'
  const shipped = join(root, 'shipped')
  const store = join(root, 'environment-releases')
  const host = '4.1.0'
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected download'))
  const warn = t.mock.method(console, 'warn', () => {})
  const release = async (version, engine = '*', directory = join(store, version, 'package')) => {
    const arcadia = {
      content: 'data.json',
      presentation: 'presentation.json',
      effectArtifact: 'effects.json',
      catalog: 'catalog.json',
    }
    const manifest = { name, version, engines: { arcadia: engine }, arcadia, arcadiaEternityPack: 'pack.json' }
    const presentation = { version: 2, defaultLocale: 'zh-CN', bindings: [], resources: [], locales: {} }
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
    await writeFile(join(directory, arcadia.presentation), JSON.stringify(presentation))
    for (const file of [arcadia.content, arcadia.effectArtifact, arcadia.catalog, manifest.arcadiaEternityPack])
      await writeFile(join(directory, file), '{}')
    if (directory !== shipped)
      await writeFile(join(store, version, '.arcadia-release-digest'), await catalogMaterialDigest(directory))
    return directory
  }
  await release('1.0.0', '*', shipped)
  await release('1.0.0', '^4')
  const usable = await release('2.0.0')
  const invalid = await release('2.1.0')
  const damaged = await release('2.2.0')
  await writeFile(join(damaged, 'data.json'), 'changed')
  await release('2.3.0', '^5')
  const checked = []
  const validate = async directory => {
    checked.push(directory)
    if (directory === invalid) throw new Error('invalid content')
  }
  const select = range => selectServerBaseInRange(store, shipped, host, range, validate, true)
  const { projects } = await fixture(t, {
    bundledPackageRoot: shipped,
    resolveBaseVersion: async range => (await select(range))?.directory,
  })
  const installed = await projects.prepareProject(
    { ...document, packages: { [name]: '^2.0.0' } },
    {},
    async dir => JSON.parse(await readFile(join(dir, 'node_modules', name, 'package.json'))).version,
  )
  assert.equal(installed, '2.0.0')
  assert.deepEqual(checked, [invalid, usable])
  assert.equal(await select('^2.1.0'), undefined)
  assert.equal(await select('2.3.0'), undefined)
  await assert.rejects(selectServerBase(store, shipped, host, '2.3.0', validate, true), /No compatible/)
  assert.equal((await select('^1.0.0')).directory, shipped)
  assert.ok(warn.mock.calls.some(call => call.arguments[0] === 'OFFICIAL_BASE_VERSION_CONFLICT'))
  assert.equal((await selectServerBase(store, shipped, host)).directory, shipped)
  assert.equal(fetch.mock.callCount(), 0)
})

test('base updates are explicit, stay within each declaration and keep exact pins', async t => {
  const { cp } = await import('node:fs/promises')
  const root = await mkdtemp(join(tmpdir(), 'bundled-update-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const release = async version => {
    const directory = join(root, 'base-' + version)
    await cp(fileURLToPath(new URL('../../../packs/base/', import.meta.url)), directory, {
      recursive: true,
      filter: path => !path.includes('/node_modules'),
    })
    const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
    await writeFile(join(directory, 'package.json'), JSON.stringify({ ...manifest, version }))
    return directory
  }
  const releases = { '1.0.0': await release('1.0.0'), '1.1.0': await release('1.1.0') }
  const bundled = join(root, 'bundled')
  await cp(releases['1.0.0'], bundled, { recursive: true })
  const name = '@arcadia-eternity/data-pack-base'
  const { workspace, projects } = await fixture(t, {
    bundledPackageRoot: bundled,
    registry: 'https://127.0.0.1:1',
    offline: true,
    resolveBaseVersion: async (range, { latest }) =>
      latest
        ? Object.entries(releases)
            .reverse()
            .find(([version]) => satisfies(version, range))?.[1]
        : undefined,
  })
  const validate = async () => ({ contentRevision: 'test', packages: [] })
  const declarations = {
    ranged: { packages: { [name]: '^1.0.0' }, sources: [] },
    pinned: { packages: { [name]: '1.0.0' }, sources: [] },
    open: { packages: { [name]: '*' }, sources: [] },
  }
  for (const [id, declaration] of Object.entries(declarations))
    await projects.prepareEnvironment(
      workspace,
      { environmentId: id, expectedRevision: null, document: { ...document, id, ...declaration } },
      validate,
    )
  const installed = async id =>
    JSON.parse(await readFile(join(workspace.root, 'environments', id, 'node_modules', name, 'package.json'), 'utf8'))
      .version
  await rm(bundled, { recursive: true })
  await cp(releases['1.1.0'], bundled, { recursive: true })
  const ranged = await workspace.getDraft('ranged')
  await projects.prepareEnvironment(
    workspace,
    { environmentId: 'ranged', document: ranged.document, expectedRevision: ranged.revision },
    validate,
  )
  assert.equal(await installed('ranged'), '1.0.0')
  const preview = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'ranged', expectedRevision: ranged.revision, dependencyUpdate: { versions: { [name]: '1.1.0' } } },
    validate,
  )
  assert.deepEqual(preview.updatePreview.changes, [{ name, before: '1.0.0', after: '1.1.0' }])
  assert.equal(await installed('ranged'), '1.0.0')
  const confirm = () =>
    projects.prepareEnvironment(
      workspace,
      {
        environmentId: 'ranged',
        expectedRevision: ranged.revision,
        dependencyUpdate: { token: preview.updatePreview.token },
      },
      validate,
    )
  await confirm()
  assert.equal(await installed('ranged'), '1.1.0')
  assert.equal(await installed('open'), '1.0.0')
  assert.equal((await workspace.getDraft('ranged')).document.packages[name], '^1.0.0')
  await assert.rejects(confirm(), { code: 'UPDATE_PREVIEW_EXPIRED' })
  const fixed = await workspace.getDraft('pinned')
  await assert.rejects(
    projects.prepareEnvironment(
      workspace,
      {
        environmentId: 'pinned',
        expectedRevision: fixed.revision,
        dependencyUpdate: { versions: { [name]: '1.1.0' } },
      },
      validate,
    ),
    { code: 'INSTALL_VERSION_INVALID' },
  )
  for (const id of Object.keys(declarations)) {
    const draft = await workspace.getDraft(id)
    await projects.prepareEnvironment(
      workspace,
      { environmentId: id, document: draft.document, expectedRevision: draft.revision, updateDependencies: true },
      validate,
    )
    const updated = await workspace.getDraft(id)
    assert.deepEqual(updated.document.packages, declarations[id].packages)
    assert.deepEqual(updated.document.sources, declarations[id].sources)
  }
  assert.deepEqual(
    [await installed('ranged'), await installed('pinned'), await installed('open')],
    ['1.1.0', '1.0.0', '1.1.0'],
  )
})
