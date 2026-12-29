import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, realpath, copyFile, readFile, readdir, cp, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ContentWorkspace, resolveEnvironmentPackageChange } from '../../../content-dev/src/content-workspace.ts'
import { LocalEnvironments } from '../local-environments.ts'
import { parsePackageSources } from '../workshop.ts'
import { AuthorWorkspaces } from '../author-workspaces.ts'
import * as authorApi from '@arcadia-eternity/content-sdk/workspace'
import { PlayerBattleEnvironments } from '../player-battle-environment.ts'
import { readInstalledEnvironmentDocument } from '../../../content-dev/src/prepared-document.ts'

const document = {
  schemaVersion: 2,
  id: 'friends',
  name: '好友环境',
  packages: { sample: '1.0.0' },
  sources: [],
  rules: { schemaVersion: 1 },
  requires: {},
}
async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'offline-environments-')))
  const project = join(root, 'material')
  await mkdir(join(project, 'node_modules/sample'), { recursive: true })
  await writeFile(join(project, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { sample: '1.0.0' } }))
  await writeFile(
    join(project, 'package-lock.json'),
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': { name: 'fixture', dependencies: { sample: '1.0.0' } },
        'node_modules/sample': { version: '1.0.0' },
      },
    }),
  )
  await writeFile(
    join(project, 'node_modules/sample/package.json'),
    JSON.stringify({ name: 'sample', version: '1.0.0' }),
  )
  await writeFile(join(project, 'node_modules/sample/index.js'), 'throw new Error("must not execute author code")')
  const requests = [],
    releases = []
  const library = {
    async prepareEnvironmentProject(doc, options) {
      requests.push({ doc, options })
      options.signal.throwIfAborted()
      return { directory: project, release: async () => releases.push(true) }
    },
  }
  const validate = async ({ signal }) => {
    signal?.throwIfAborted()
    return { contentRevision: 'test:static', packages: [{ name: 'sample', version: '1.0.0' }] }
  }
  const instances = []
  const open = (options = {}) => {
    const api = new LocalEnvironments({
      openWorkspace: () => ContentWorkspace.open(join(root, 'workspace'), { retentions: { list: async () => [] } }),
      library,
      validate,
      resolvePackageChange: resolveEnvironmentPackageChange,
      parsePackageSources,
      ...options,
    })
    instances.push(api)
    return api
  }
  t.after(async () => {
    for (const api of instances) await api.close()
    await rm(root, { recursive: true, force: true })
  })
  return { root, validate, instances, open, requests, releases, library, project }
}
async function complete(api, id) {
  // Preparation includes real npm inspection, which can take seconds on CI runners.
  const deadline = performance.now() + 30000
  let lastJob
  while (performance.now() < deadline) {
    const job = (await api.snapshot()).operations.find(job => job.id === id)
    lastJob = job
    if (!['queued', 'running'].includes(job.status)) return job
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error(`local environment task timed out: ${JSON.stringify(lastJob)}`)
}
test('a local environment owns one release checkout and guards stale or divergent sources', async t => {
  const { root, open } = await fixture(t)
  const local = open()
  const workspace = await local.ready()
  const saved = await workspace.saveDraft({ document, expectedRevision: null })
  const options = {
    root: join(root, 'ugc'),
    api: async () => authorApi,
    releaseDocument: (id, revision) => local.releaseDocument(id, revision),
  }
  let manager = new AuthorWorkspaces(options)
  try {
    await assert.rejects(manager.prepareEnvironmentRelease('friends', 'old'), { code: 'REVISION_CONFLICT' })
    const project = await manager.prepareEnvironmentRelease('friends', saved.revision)
    assert.equal(project.kind, 'environment')
    assert.equal(project.localEnvironmentId, 'friends')
    await manager.assertCurrentEnvironment(project.id)
    assert.match(
      await readFile(join(project.directory, '.github/workflows/release-pack.yml'), 'utf8'),
      /Release environment/,
    )
    const session = await manager.session(project.id)
    for (const [field, value] of [
      ['name', '@example/cup'],
      ['version', '2.0.0'],
    ]) {
      const source = await session.workspace.read('package.json')
      await session.workspace.editPackage({ field, value, expectedVersion: source.version })
    }
    await manager.close()
    manager = new AuthorWorkspaces(options)
    const next = { ...document, name: '新赛季', packages: { sample: '^1.2.3' } }
    const updated = await workspace.saveDraft({ document: next, expectedRevision: saved.revision })
    await assert.rejects(manager.assertCurrentEnvironment(project.id), /重新发布/)
    const reopened = await manager.prepareEnvironmentRelease('friends', updated.revision)
    assert.equal(reopened.id, project.id)
    await manager.assertCurrentEnvironment(project.id)
    const file = join(project.directory, 'package.json')
    const manifest = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(manifest.name, '@example/cup')
    assert.equal(manifest.version, '2.0.0')
    assert.deepEqual(manifest.dependencies, next.packages)
    assert.equal(manifest.arcadiaEnvironment.name, next.name)
    assert.equal((await workspace.getDraft('friends')).revision, updated.revision)
    manifest.arcadiaEnvironment.name = '外部改动'
    await writeFile(file, JSON.stringify(manifest))
    await assert.rejects(manager.prepareEnvironmentRelease('friends', updated.revision), /外部修改/)
    assert.equal(JSON.parse(await readFile(file, 'utf8')).arcadiaEnvironment.name, '外部改动')
    await manager.detachEnvironment('friends')
    assert.equal((await manager.entry(project.id)).localEnvironmentId, undefined)
    const replacement = await manager.prepareEnvironmentRelease('friends', updated.revision)
    assert.notEqual(replacement.id, project.id)
    const withFile = await workspace.saveDraft({
      document: { ...document, packages: { sample: 'file:candidates/sample.tgz' } },
      expectedRevision: updated.revision,
    })
    await assert.rejects(manager.prepareEnvironmentRelease('friends', withFile.revision), {
      code: 'ENVIRONMENT_LOCAL_DEPENDENCY',
    })
  } finally {
    await manager.close()
  }
})
test('offline drafts survive reopening, reject stale writes and installations copy materials independently', async t => {
  const f = await fixture(t)
  let api = f.open()
  const saved = await (await api.ready()).saveDraft({ document, expectedRevision: null })
  assert.equal(f.requests.length, 0)
  await api.close()
  api = f.open()
  const restored = (await api.snapshot()).environments[0]
  assert.equal(restored.revision, saved.revision)
  await assert.rejects(
    (await api.ready()).saveDraft({ document: { ...document, name: '冲突' }, expectedRevision: 'stale' }),
    { code: 'REVISION_CONFLICT' },
  )
  const started = await api.request({ action: 'apply', document, expectedRevision: saved.revision })
  const job = await complete(api, started.operationId)
  assert.equal(job.status, 'succeeded', JSON.stringify(job.error))
  assert.equal(f.requests[0].options.offline, true)
  assert.equal(f.releases.length, 1)
  assert.equal('directory' in job.result, false)
  await rm(f.project, { recursive: true })
  const exported = await api.request({ action: 'export', installationId: job.result.installationId })
  assert.ok(exported)
  const current = (await api.snapshot()).environments[0]
  await api.request({ action: 'delete-draft', environmentId: document.id, expectedRevision: current.revision })
  assert.equal((await api.snapshot()).environments.length, 0)
})
test('battle CLI snapshots retain the applied rules and release only their temporary npm materials', async t => {
  const f = await fixture(t)
  const api = f.open()
  const workspace = await api.ready()
  const applied = await api.waitForOperation(
    (await api.request({ action: 'apply', document, expectedRevision: null })).operationId,
  )
  await workspace.saveDraft({ document: { ...document, name: 'New draft' }, expectedRevision: applied.draftRevision })
  const grants = new PlayerBattleEnvironments(api)
  try {
    const lease = await grants.request({ operation: 'battle-environment-acquire', environmentId: document.id })
    assert.equal(lease.draftRevision, applied.draftRevision)
    assert.equal(lease.contentRevision, applied.contentRevision)
    assert.deepEqual(await readInstalledEnvironmentDocument(lease.directory, lease.contentRevision), document)
    assert.equal((await workspace.getDraft(document.id)).document.name, 'New draft')
    const admission = JSON.parse(await readFile(join(lease.directory, 'arcadia-admission.json')))
    assert.deepEqual(admission, { format: 'arcadia.npm-admission', version: 2, profile: 'local-development' })
    const release = { operation: 'battle-environment-release', leaseId: lease.leaseId }
    assert.deepEqual(await grants.request(release), { released: true })
    assert.deepEqual(await grants.request(release), { released: true })
    await assert.rejects(readdir(lease.directory), { code: 'ENOENT' })
    assert.equal((await workspace.getInstallation(document.id)).status, 'ready')
  } finally {
    await grants.close()
  }
})

test('previews a subscription without changing the workspace or acquiring it twice', async t => {
  const f = await fixture(t)
  let acquired = 0
  const api = f.open({
    async acquireRecipe(source, staging) {
      acquired++
      await mkdir(staging, { recursive: true })
      const version = source.spec.split('@').at(-1)
      await writeFile(
        join(staging, 'package.json'),
        JSON.stringify({ name: '@fixture/environment', version, dependencies: {} }),
      )
      return { document, directory: staging, integrity: 'sha512-' + 'A'.repeat(86) + '==' }
    },
  })
  const source = version => ({ kind: 'npm', spec: `@fixture/environment@${version}` })
  const install = await api.installRecipe(source('1.0.0'), {})
  await api.waitForOperation(install.operationId)
  const before = (await api.snapshot()).environments[0]
  const update = async releaseUpdate =>
    api.waitForOperation(
      (
        await api.installRecipe(source('1.1.0'), {
          environmentId: document.id,
          expectedRevision: before.revision,
          releaseUpdate,
          releasePackage: { name: '@fixture/environment', version: '1.1.0' },
        })
      ).operationId,
    )
  const preview = await update('preview')
  assert.deepEqual((await api.snapshot()).environments[0], before)
  assert.ok(preview.updatePreview.token)
  await update({ token: preview.updatePreview.token })
  assert.equal((await api.snapshot()).environments[0].environmentPackage.version, '1.1.0')
  assert.equal(acquired, 2)
})

test('installs a recipe into a new persistent environment without replacing packages or existing material', async t => {
  const f = await fixture(t)
  const acquisitions = []
  const api = f.open({
    acquireRecipe: async (source, staging, { signal, offline }) => {
      signal.throwIfAborted()
      await mkdir(staging, { recursive: true })
      await writeFile(
        join(staging, 'package.json'),
        JSON.stringify({ name: '@fixture/environment', version: '1.2.3', dependencies: {} }),
      )
      acquisitions.push({ source, offline, staging })
      return { document, directory: staging, integrity: 'sha512-' + 'A'.repeat(86) + '==' }
    },
  })
  const file = { action: 'install-recipe', source: { kind: 'file' } }
  const selected = join(f.root, 'friends.tgz')
  await writeFile(selected, 'fixture archive')
  const chooser = { chooseRecipeArchive: async () => selected }
  assert.equal(await api.request(file, { chooseRecipeArchive: async () => null }), null)
  await assert.rejects(api.request({ ...file, source: { kind: 'file', file: selected } }, chooser), {
    code: 'INVALID_REQUEST',
  })
  await assert.rejects(api.request({ ...file, environmentId: '../escape' }, chooser), { code: 'RESOURCE_ID_INVALID' })
  const result = await complete(api, (await api.request(file, chooser)).operationId)
  assert.equal(result.kind, 'environment.install-recipe')
  assert.equal(result.status, 'succeeded', JSON.stringify(result.error))
  assert.equal(result.result.environmentId, document.id)
  assert.equal(result.result.installationId, document.id)
  assert.deepEqual(acquisitions[0].source, { kind: 'archive', file: selected })
  assert.equal(acquisitions[0].offline, true)
  assert.equal(f.requests[0].options.offline, true)
  assert.equal(f.requests[0].options.projectDirectory, acquisitions[0].staging)
  assert.equal('directory' in result.result, false)
  const personalMaterial = join(f.root, 'workspace/environments/friends/custom-note.txt')
  await writeFile(personalMaterial, 'retain')
  const duplicate = await complete(api, (await api.request(file, chooser)).operationId)
  assert.equal(duplicate.error.code, 'ENVIRONMENT_ALREADY_EXISTS')
  assert.equal(await readFile(personalMaterial, 'utf8'), 'retain')
  assert.equal(f.requests.length, 1)
  const npm = {
    action: 'install-recipe',
    source: { kind: 'npm', spec: '@fixture/environment@1.2.3' },
    allowDownload: true,
    environmentId: 'league',
  }
  const installed = await complete(api, (await api.request(npm)).operationId)
  assert.equal(installed.status, 'succeeded', JSON.stringify(installed.error))
  assert.deepEqual(acquisitions.at(-1).source, npm.source)
  assert.equal(acquisitions.at(-1).offline, false)
  assert.equal(f.requests.at(-1).options.offline, false)
  const league = (await api.snapshot()).environments.find(item => item.document.id === 'league')
  assert.equal(league.readOnly, true)
  await assert.rejects(api.releaseDocument('league', league.revision), { code: 'ENVIRONMENT_READ_ONLY' })
  await assert.rejects(
    api.request({
      action: 'add-package',
      environmentId: 'league',
      expectedRevision: league.revision,
      name: 'sample',
      version: '1.0.0',
    }),
    { code: 'ENVIRONMENT_READ_ONLY' },
  )
  const copy = {
    action: 'apply',
    copyFrom: 'league',
    copyFromRevision: league.revision,
    expectedRevision: null,
    document: { ...league.document, id: 'league-copy', name: '联赛副本' },
  }
  const stale = await api.request({ ...copy, copyFromRevision: 'stale' })
  assert.equal((await complete(api, stale.operationId)).error.code, 'REVISION_CONFLICT')
  const copied = await api.request(copy)
  assert.equal((await complete(api, copied.operationId)).status, 'succeeded')
  const snapshot = await api.snapshot()
  assert.deepEqual(
    snapshot.environments.find(item => item.document.id === 'league'),
    league,
  )
  assert.equal(snapshot.environments.find(item => item.document.id === 'league-copy').readOnly, undefined)
  assert.deepEqual(await readdir(join(f.root, 'workspace/staging')), [])
  await api.close()
  const restored = await f.open().snapshot()
  assert.deepEqual(restored.installations.map(i => i.environmentId).sort(), ['friends', 'league', 'league-copy'])
  assert.deepEqual(restored.environments.find(d => d.document.id === 'friends').document, document)
  assert.equal(restored.selectedEnvironmentId, undefined)
})

test('cancels preparation without publishing a version and keeps the saved draft', async t => {
  const f = await fixture(t)
  f.library.prepareEnvironmentProject = async (_document, { signal }) =>
    new Promise((_resolve, reject) => {
      if (signal.aborted) reject(signal.reason)
      else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  const api = f.open()
  const draft = await (await api.ready()).saveDraft({ document, expectedRevision: null })
  const job = await api.request({ action: 'apply', document, expectedRevision: draft.revision })
  const queued = await api.request({ action: 'apply', document, expectedRevision: draft.revision })
  assert.equal((await api.snapshot()).operations.find(item => item.id === queued.operationId).status, 'queued')
  await api.request({ action: 'cancel', operationId: queued.operationId })
  await api.request({ action: 'cancel', operationId: job.operationId })
  assert.equal((await complete(api, job.operationId)).status, 'cancelled')
  assert.equal((await complete(api, queued.operationId)).status, 'cancelled')
  assert.equal((await api.snapshot()).installations.length, 0)
  assert.equal((await api.snapshot()).environments.length, 1)
})
test('imports a portable copy without overwriting an existing local draft', async t => {
  const f = await fixture(t)
  const api = f.open()
  const draft = await (await api.ready()).saveDraft({ document, expectedRevision: null })
  const started = await api.request({ action: 'apply', document, expectedRevision: draft.revision })
  const version = (await complete(api, started.operationId)).result
  const bundle = await api.request({ action: 'export', installationId: version.installationId })
  const duplicate = await api.request({ action: 'import', bundle })
  assert.equal((await complete(api, duplicate.operationId)).status, 'failed')
  assert.equal((await api.snapshot()).environments[0].document.id, document.id)
  const imported = await api.request({ action: 'import', bundle, environmentId: 'copied' })
  const result = await complete(api, imported.operationId)
  assert.equal(result.status, 'succeeded', JSON.stringify(result.error))
  assert.equal(result.result.environmentId, 'copied')
  assert.equal((await api.snapshot()).environments.length, 2)
  await api.request({ action: 'clear-installation', installationId: version.installationId })
  const copy = await api.request({ action: 'export', installationId: result.result.installationId })
  assert.ok(copy)
})

test('failed captured tasks can be retried, report real stages and clear terminal records', async t => {
  const f = await fixture(t)
  const acquire = f.library.prepareEnvironmentProject
  let failOnce = true
  f.library.prepareEnvironmentProject = async (doc, options) => {
    await options.onProgress({ stage: 'installing' })
    if (failOnce) {
      failOnce = false
      throw new Error('installation failed')
    }
    return acquire(doc, options)
  }
  const api = f.open()
  const draft = await (await api.ready()).saveDraft({ document, expectedRevision: null })
  const first = await api.request({ action: 'apply', document, expectedRevision: draft.revision })
  const failed = await complete(api, first.operationId)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.progress.stage, 'installing')
  const retry = await api.request({ action: 'retry', operationId: first.operationId })
  assert.equal((await complete(api, retry.operationId)).status, 'succeeded')
  assert.equal((await api.snapshot()).installations.length, 1)
  await api.request({ action: 'clear-completed' })
  assert.deepEqual((await api.snapshot()).operations, [])
})

// The Electron ASAR has no workspace packages; they live in the separate runtime.
test('relocated desktop environment module loads without workspace packages and delegates package state', async t => {
  const root = await mkdtemp(join(tmpdir(), 'relocated-environments-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const webRequire = createRequire(new URL('../../package.json', import.meta.url))
  const semverEntry = webRequire.resolve('semver')
  await mkdir(join(root, 'node_modules'), { recursive: true })
  await symlink(dirname(semverEntry), join(root, 'node_modules/semver'), 'dir')
  const file = join(root, 'local-environments.ts')
  await copyFile(new URL('../local-environments.ts', import.meta.url), file)
  const { LocalEnvironments: Relocated } = await import(pathToFileURL(file).href)
  const workspace = { root, close: async () => {}, isExternalEnvironment: async () => false }
  const input = { action: 'remove-package', environmentId: 'friends', name: 'sample', expectedRevision: 'current' }
  const api = new Relocated({
    openWorkspace: async () => workspace,
    resolvePackageChange: async (actualWorkspace, actualInput) => {
      assert.equal(actualWorkspace, workspace)
      assert.equal(actualInput, input)
      return { document, expectedRevision: actualInput.expectedRevision }
    },
  })
  assert.equal(typeof (await api.request(input)).operationId, 'string')
  await api.close()
})

test('one apply action creates and updates the installation without saving a draft first', async t => {
  const f = await fixture(t)
  const api = f.open()
  let submitted = await api.request({ action: 'apply', document, expectedRevision: null })
  assert.equal((await complete(api, submitted.operationId)).status, 'succeeded')
  const original = (await api.snapshot()).environments[0]
  f.library.prepareEnvironmentProject = async () => {
    throw new Error('download failed')
  }
  submitted = await api.request({
    action: 'apply',
    document: { ...document, name: 'Rejected' },
    expectedRevision: original.revision,
  })
  assert.equal((await complete(api, submitted.operationId)).status, 'failed')
  assert.deepEqual((await api.snapshot()).environments[0], original)
})

test("updating dependencies re-resolves only the requested environment and may reuse other environments' base", async t => {
  const f = await fixture(t)
  const api = f.open()
  for (const id of ['friends', 'other']) {
    const created = await api.request({ action: 'apply', document: { ...document, id }, expectedRevision: null })
    assert.equal((await complete(api, created.operationId)).status, 'succeeded')
  }
  const [friends, other] = (await api.snapshot()).environments
  f.requests.length = 0
  const updated = await api.request({
    action: 'apply',
    document: friends.document,
    expectedRevision: friends.revision,
    updateDependencies: true,
  })
  assert.equal((await complete(api, updated.operationId)).status, 'succeeded')
  assert.equal(f.requests.length, 1)
  const [{ doc, options }] = f.requests
  assert.deepEqual(doc, friends.document)
  assert.equal(options.updateDependencies, true)
  assert.equal(options.offline, false)
  assert.ok(options.baseRoots.some(path => path.includes(join('environments', 'other', 'node_modules'))))
  assert.deepEqual(
    (await api.snapshot()).environments.find(item => item.document.id === 'other'),
    other,
  )
})

test('migrates the working local selection once and preserves selected environments and live leases', async t => {
  const f = await fixture(t)
  let migrations = 0
  f.library.acquireInitialEnvironment = async () => {
    migrations++
    return { directory: f.project, packages: [{ name: 'sample', version: '1.0.0' }], release: async () => {} }
  }
  let api = f.open()
  const first = await api.snapshot()
  assert.equal(first.environments.length, 1)
  assert.equal(first.selectedEnvironmentId, first.environments[0].document.id)
  assert.deepEqual(first.environments[0].document.packages, { sample: '1.0.0' })
  const original = await api.acquireProject()
  const apply = await api.request({ action: 'apply', document, expectedRevision: null })
  assert.equal((await complete(api, apply.operationId)).status, 'succeeded')
  const select = await api.request({ action: 'select', environmentId: document.id })
  assert.equal((await complete(api, select.operationId)).status, 'succeeded')
  await assert.rejects(api.request({ action: 'references', installationId: document.id }), { code: 'INVALID_ACTION' })
  const next = await api.acquireProject()
  assert.equal(next.document.id, document.id)
  assert.equal(original.document.id, first.selectedEnvironmentId)
  assert.notEqual(original.directory, next.directory)
  await assert.rejects(api.request({ action: 'clear-installation', installationId: document.id }), {
    code: 'ENVIRONMENT_IN_USE',
  })
  const invalid = await api.request({ action: 'select', environmentId: 'missing' })
  assert.equal((await complete(api, invalid.operationId)).status, 'failed')
  assert.equal((await api.snapshot()).selectedEnvironmentId, document.id)
  await original.release()
  await next.release()
  await api.close()
  api = f.open()
  assert.equal((await api.snapshot()).selectedEnvironmentId, document.id)
  assert.equal(migrations, 1)
})

test('local add-package accepts a new version declaration and applies it atomically', async t => {
  const f = await fixture(t)
  const api = f.open()
  const workspace = await api.ready()
  const saved = await workspace.saveDraft({ expectedRevision: null, document: { ...document, packages: {} } })
  const input = {
    action: 'add-package',
    environmentId: document.id,
    name: 'sample',
    version: '^1.0.0',
    selectedPackage: { name: 'sample', version: '1.0.0' },
    packageSources: { npmRegistry: 'https://registry.npmmirror.com/' },
    expectedRevision: saved.revision,
  }
  await assert.rejects(api.request({ ...input, enabled: true }), { code: 'INVALID_REQUEST' })
  await assert.rejects(api.request({ ...input, action: 'package-state' }), { code: 'INVALID_ACTION' })
  const started = await api.request(input)
  assert.equal((await complete(api, started.operationId)).status, 'succeeded')
  assert.deepEqual(f.requests[0].options.dependencyUpdate, { versions: { sample: '1.0.0' } })
  assert.equal(f.requests[0].options.offline, true)
  assert.deepEqual(f.requests[0].options.packageSources, input.packageSources)
  assert.equal((await workspace.getDraft(document.id)).document.packages.sample, '^1.0.0')
  const revision = (await workspace.getDraft(document.id)).revision
  await assert.rejects(api.request(input), { code: 'REVISION_CONFLICT' })
  assert.equal((await workspace.getDraft(document.id)).revision, revision)
})

test('new local environments use the selected registry cache without authorizing downloads', async t => {
  const f = await fixture(t)
  const api = f.open()
  const input = { action: 'apply', document, expectedRevision: null, allowDownload: false }
  await assert.rejects(
    api.request({ ...input, packageSources: { npmRegistry: 'http://registry.invalid/' } }),
    /WORKSHOP_REQUEST_INVALID/,
  )
  assert.equal(f.requests.length, 0)
  const started = await api.request({ ...input, packageSources: { npmRegistry: 'https://registry.example/npm' } })
  assert.equal((await complete(api, started.operationId)).status, 'succeeded')
  assert.equal(f.requests[0].options.offline, true)
  assert.deepEqual(f.requests[0].options.packageSources, { npmRegistry: 'https://registry.example/npm/' })
})

test('archives legacy removed declarations before rewriting an environment', async t => {
  const f = await fixture(t)
  const api = f.open()
  const workspace = await api.ready()
  await workspace.saveDraft({ document, expectedRevision: null })
  const manifestFile = join(workspace.root, 'environments', document.id, 'package.json')
  const legacy = JSON.parse(await readFile(manifestFile, 'utf8'))
  legacy.arcadiaEnvironment.disabled = { packages: { old: '^1' }, sources: [] }
  const original = JSON.stringify(legacy)
  await writeFile(manifestFile, original)
  const loaded = await workspace.getDraft(document.id)
  assert.equal(loaded.document.disabled, undefined)
  await workspace.saveDraft({ document: loaded.document, expectedRevision: loaded.revision })
  const backups = await readdir(join(workspace.root, 'migration-backups'))
  assert.equal(backups.length, 1)
  assert.equal(await readFile(join(workspace.root, 'migration-backups', backups[0]), 'utf8'), original)
  assert.equal(JSON.parse(await readFile(manifestFile, 'utf8')).arcadiaEnvironment.disabled, undefined)
})

test('recovering an interrupted import archives legacy declarations before replacing the manifest', async t => {
  const f = await fixture(t)
  const workspace = await f.open().ready()
  await workspace.prepareEnvironment(
    { environmentId: document.id, document, expectedRevision: null, projectDirectory: f.project },
    async () => ({ contentRevision: 'test', packages: [] }),
  )
  const directory = join(workspace.root, 'environments', document.id)
  const preparedManifest = await readFile(join(directory, 'package.json'), 'utf8')
  const manifest = JSON.parse(preparedManifest)
  manifest.arcadiaEnvironment.disabled = { packages: { old: '^1' }, sources: [] }
  const original = JSON.stringify(manifest)
  await writeFile(join(directory, 'package.json'), original)
  const draft = await workspace.getDraft(document.id)
  const importId = 'a'.repeat(64)
  const staging = 'prepare-' + randomUUID()
  const stagedDirectory = join(workspace.root, 'staging', staging)
  await cp(directory, stagedDirectory, { recursive: true })
  // Staging must match the exact bytes hashed by the preparation receipt.
  await writeFile(join(stagedDirectory, 'package.json'), preparedManifest)
  const metadata = JSON.parse(await readFile(join(stagedDirectory, '.arcadia-prepared.json'), 'utf8'))
  await writeFile(join(stagedDirectory, '.arcadia-prepared.json'), JSON.stringify({ ...metadata, importId }))
  await writeFile(
    join(workspace.root, 'imports', importId + '.json'),
    JSON.stringify({ environmentId: document.id, staging, expectedRevision: draft.revision, completed: false }),
  )
  await workspace.recoverImport(importId)
  const backups = await readdir(join(workspace.root, 'migration-backups'))
  assert.equal(await readFile(join(workspace.root, 'migration-backups', backups[0]), 'utf8'), original)
  assert.equal(
    JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')).arcadiaEnvironment.disabled,
    undefined,
  )
})

test('migrates the generated default to the shared installation, preserves edits and protects every write path', async t => {
  const f = await fixture(t)
  const id = 'builtin-server'
  const old = 'local-' + randomUUID()
  const edited = 'local-' + randomUUID()
  const builtin = { ...document, id, name: '默认环境' }
  const host = await ContentWorkspace.open(join(f.root, 'managed'))
  f.instances.push(host)
  let api = f.open()
  const personal = await api.ready()
  const prepare = (workspace, doc) =>
    workspace.prepareEnvironment(
      { environmentId: doc.id, document: doc, projectDirectory: f.project, expectedRevision: null },
      f.validate,
    )
  const { extended: extendedId } = await host.registerBuiltinEnvironments([id, 'extended'], {})
  await prepare(host, { ...builtin, id: extendedId, name: '120 资质 · 神魔化与二代' })
  await prepare(host, builtin)
  await prepare(personal, { ...builtin, id: old })
  await prepare(personal, { ...builtin, id: edited, name: '自定义规则' })
  await prepare(personal, { ...builtin, name: '同 ID 的私人环境' })
  const select = await api.request({ action: 'select', environmentId: old })
  assert.equal((await complete(api, select.operationId)).status, 'succeeded')
  await api.close()
  const shared = {
    openBuiltin: async () => ({ workspace: host, id }),
    acquireRecipe: async () => ({ directory: f.project, document: builtin }),
  }
  api = f.open(shared)
  const migrated = await api.snapshot()
  assert.equal(migrated.selectedEnvironmentId, id)
  assert.deepEqual(
    migrated.environments.filter(item => item.builtin).map(item => item.document.id),
    [id, extendedId],
  )
  assert.equal(migrated.environments.length, 4)
  const privateCopy = migrated.environments.find(item => item.document.name === '同 ID 的私人环境').document.id
  assert.notEqual(privateCopy, id)
  const listed = await (await api.hostingWorkspace()).listInstallations()
  assert.deepEqual(listed.map(item => item.environmentId).sort(), [privateCopy, edited].sort())
  const lease = await api.acquireProject(old)
  assert.equal(lease.document.id, id)
  await lease.release()
  const bundle = await api.request({ action: 'export', installationId: old })
  assert.equal(bundle.document.id, id)
  for (const target of [id, old, extendedId]) {
    for (const request of [
      { action: 'apply', document: { ...builtin, id: target, name: '新名称' } },
      { action: 'install-recipe', source: { kind: 'npm', spec: 'official@1.0.0' }, environmentId: target },
      { action: 'add-package', environmentId: target },
      { action: 'remove-package', environmentId: target },
      { action: 'delete-draft', environmentId: target },
      { action: 'clear-installation', installationId: target },
      { action: 'use-member', targetId: target },
      { action: 'import', bundle, environmentId: target },
    ])
      await assert.rejects(api.request(request), { code: 'ENVIRONMENT_READ_ONLY' })
  }
  await assert.rejects(api.request({ action: 'import', bundle }), { code: 'ENVIRONMENT_READ_ONLY' })
  const sameIdRecipe = await api.request({ action: 'install-recipe', source: { kind: 'npm', spec: 'official@1.0.0' } })
  assert.equal((await complete(api, sameIdRecipe.operationId)).error.code, 'BUILTIN_ENVIRONMENT_READ_ONLY')
  const copy = await api.request({
    action: 'apply',
    copyFrom: extendedId,
    document: { ...builtin, id: 'my-copy' },
    expectedRevision: null,
  })
  assert.equal((await complete(api, copy.operationId)).status, 'succeeded')
  const selected = await api.request({ action: 'select', environmentId: extendedId })
  assert.equal((await complete(api, selected.operationId)).status, 'succeeded')
  await api.close()
  api = f.open(shared)
  const restored = await api.snapshot()
  assert.deepEqual(
    restored.environments.map(item => item.document.id).sort(),
    [privateCopy, edited, id, extendedId, 'my-copy'].sort(),
  )
  assert.equal(restored.selectedEnvironmentId, extendedId)
  const selectedLease = await api.acquireProject()
  assert.equal(selectedLease.environmentId, extendedId)
  await selectedLease.release()
})

test('restores the previous 120 selection and keeps a colliding personal draft editable', async t => {
  const f = await fixture(t)
  const oldId = 'builtin-' + randomUUID()
  const id = 'training-120'
  const host = await ContentWorkspace.open(join(f.root, 'managed'))
  f.instances.push(host)
  await host.registerBuiltinEnvironments([id], { [id]: oldId })
  await host.prepareEnvironment(
    { environmentId: id, document: { ...document, id }, projectDirectory: f.project, expectedRevision: null },
    f.validate,
  )
  const initial = f.open()
  const personal = await initial.ready()
  await personal.saveDraft({ document: { ...document, id, name: '我的规则' }, expectedRevision: null })
  await writeFile(
    join(personal.root, 'local-selection.json'),
    JSON.stringify({ environmentId: oldId, builtinAliases: [] }),
  )
  await initial.close()
  const open = () => f.open({ openBuiltin: async () => ({ workspace: host, id }) })
  const upgraded = open()
  const snapshot = await upgraded.snapshot()
  assert.equal(snapshot.selectedEnvironmentId, id)
  const preserved = snapshot.environments.find(draft => draft.document.name === '我的规则')
  assert.ok(preserved && !preserved.builtin)
  const lease = await upgraded.acquireProject(oldId)
  assert.equal(lease.environmentId, id)
  await lease.release()
  await upgraded.close()
  const reopened = await open().snapshot()
  assert.deepEqual(reopened.environments, snapshot.environments)
  assert.equal(reopened.selectedEnvironmentId, id)
})
