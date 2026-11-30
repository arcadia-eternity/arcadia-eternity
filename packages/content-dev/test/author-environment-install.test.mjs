import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { create } from 'tar'
import { acquireAuthorEnvironment, parseAuthorEnvironmentNpmSpec } from '../src/author-environment-source.ts'
import { installAuthorEnvironment } from '../src/author-environment-install.ts'
import { AuthorWorkspace } from '../src/workspace.ts'
import { findAuthorInstallation } from '../src/author-install.ts'
import { authorWorkshop } from '../src/author-workshop.ts'
import { gitHttpsFixture } from './fixtures/git-https.mjs'

const recipe = {
  name: '@sample/training',
  version: '1.0.1',
  arcadiaEnvironment: {
    schemaVersion: 2,
    id: 'training',
    name: 'Training',
    sources: [],
    rules: { schemaVersion: 1 },
    requires: {},
  },
  dependencies: {},
}
async function archive(root, manifest = recipe, files = {}) {
  const path = await mkdtemp(join(root, 'build-'))
  await mkdir(join(path, 'package'))
  await writeFile(join(path, 'package/package.json'), JSON.stringify(manifest))
  for (const [name, data] of Object.entries(files)) await writeFile(join(path, 'package', name), data)
  const file = join(path, 'recipe.tgz')
  await create({ file, cwd: path, gzip: true }, ['package'])
  return file
}
async function scratch(t) {
  const path = await mkdtemp(join(tmpdir(), 'arcadia-author-env-install-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}

async function primeCache(cache, source, archiveBytes) {
  const integrity = 'sha512-' + createHash('sha512').update(archiveBytes).digest('base64')
  // Populate the same npm HTTP cache entries that pacote reads on a subsequent offline install.
  const require = createRequire(import.meta.url)
  const cacache = createRequire(require.resolve('pacote'))('cacache')
  const url = 'https://registry.npmjs.org/@sample%2ftraining'
  const tarball = 'https://registry.npmjs.org/@sample/training/-/training-1.0.1.tgz'
  const registryManifest = { name: source.name, version: source.version, dist: { tarball, integrity } }
  const metadata = JSON.stringify({
    name: source.name,
    'dist-tags': { latest: '1.0.1' },
    versions: { '1.0.1': registryManifest, '1.0.2': { ...registryManifest, version: '1.0.2' } },
  })
  for (const [key, bytes] of [
    [url, metadata],
    [tarball, archiveBytes],
  ]) {
    await cacache.put(join(cache, '_cacache'), 'make-fetch-happen:request-cache:' + key, bytes, {
      metadata: {
        time: Date.now(),
        url: key,
        reqHeaders:
          key === url ? { accept: 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8, */*' } : {},
        resHeaders: { 'cache-control': 'max-age=3600' },
        options: { compress: true },
      },
    })
  }
  return integrity
}

test('reads the exact scoped npm recipe and its original archive integrity from a primed offline cache', async t => {
  const root = await scratch(t)
  const cache = join(root, 'npm-cache')
  const source = parseAuthorEnvironmentNpmSpec('@sample/training@1.0.1')
  const archiveBytes = await readFile(
    await archive(root, { ...recipe, scripts: { prepare: 'exit 1' } }, { 'code.cjs': 'throw Error()' }),
  )
  const integrity = await primeCache(cache, source, archiveBytes)
  const result = await acquireAuthorEnvironment(source, join(root, 'project'), { offline: true, cache })
  assert.equal(result.integrity, integrity)
  assert.equal(result.document.id, 'training')
  assert.deepEqual(await readdir(result.directory), ['package.json'])
  assert.equal(JSON.parse(await readFile(join(result.directory, 'package.json'))).scripts, undefined)
  await assert.rejects(
    acquireAuthorEnvironment({ ...source, version: '1.0.2' }, join(root, 'absent'), { offline: true, cache }),
    { code: 'SOURCE_PACKAGE_IDENTITY_MISMATCH' },
  )
  const owner = await AuthorWorkspace.open(result.directory, { watch: false })
  t.after(() => owner.close())
  const priorCache = process.env.npm_config_cache
  process.env.npm_config_cache = cache
  try {
    const installed = await installAuthorEnvironment(owner, { source, offline: true })
    assert.equal(installed.integrity, integrity)
    assert.ok(await findAuthorInstallation(installed.directory, {}))
  } finally {
    if (priorCache === undefined) delete process.env.npm_config_cache
    else process.env.npm_config_cache = priorCache
  }
  for (const invalid of ['@sample/training', 'training@^1.0.0', 'file:fixture.tgz', '@sample/training@latest']) {
    assert.throws(() => parseAuthorEnvironmentNpmSpec(invalid), { code: 'ENVIRONMENT_PACKAGE_ID_INVALID' })
  }
})

test('acquires Git recipes by release tag and commit, including a newly pushed release', async t => {
  const root = await scratch(t)
  const fixture = await gitHttpsFixture(t, root)
  const remote = await fixture.addRepo('training')
  const previous = process.env.GIT_SSL_CAINFO
  process.env.GIT_SSL_CAINFO = fixture.cert
  t.after(() => {
    if (previous === undefined) delete process.env.GIT_SSL_CAINFO
    else process.env.GIT_SSL_CAINFO = previous
  })
  const lock = JSON.stringify({ note: '$Format:%H$', lockfileVersion: 3, packages: { '': { dependencies: {} } } })
  await writeFile(
    join(remote.repo, '.gitattributes'),
    'package-lock.json export-ignore export-subst\nnpm-shrinkwrap.json export-ignore export-subst\n',
  )
  const publish = async (version, lockfile = 'package-lock.json', bytes = lock) => {
    await writeFile(
      join(remote.repo, 'package.json'),
      JSON.stringify({ ...recipe, version, scripts: { prepare: 'exit 1' } }),
    )
    await writeFile(join(remote.repo, lockfile), bytes)
    return remote.publish(version)
  }
  const acquire = (ref, destination) =>
    acquireAuthorEnvironment(
      parseAuthorEnvironmentNpmSpec(`${recipe.name}@git+${remote.url}#${ref}`),
      join(root, destination),
      {
        cache: join(root, 'cache'),
      },
    )
  const first = await publish('0.1.0')
  const tagged = await acquire('semver:0.1.0', 'first')
  assert.equal(tagged.version, '0.1.0')
  assert.equal(await readFile(join(tagged.directory, 'package-lock.json'), 'utf8'), lock)
  await publish('0.2.0', 'npm-shrinkwrap.json', lock + '\n')
  const next = await acquire('semver:0.2.0', 'second')
  assert.equal(next.version, '0.2.0')
  assert.equal(await readFile(join(next.directory, 'package-lock.json'), 'utf8'), lock + '\n')
  const pinned = await acquire(first, 'pinned')
  assert.equal(pinned.version, '0.1.0')
  assert.equal(pinned.integrity, tagged.integrity)
  assert.ok(fixture.requests.filter(path => path.endsWith('/git-upload-pack')).length >= 3)
  const requests = fixture.requests.length
  await assert.rejects(
    acquireAuthorEnvironment(
      parseAuthorEnvironmentNpmSpec(`${recipe.name}@git+${remote.url}#${first}`),
      join(root, 'offline'),
      { offline: true },
    ),
    { code: 'WORKSHOP_OFFLINE' },
  )
  assert.equal(fixture.requests.length, requests)
  const invalid = await publish('0.3.0', 'npm-shrinkwrap.json', '{"lockfileVersion":1}')
  await assert.rejects(acquire(invalid, 'invalid'), { code: 'INSTALL_LOCK_INVALID' })
  await assert.rejects(access(join(root, 'invalid')), { code: 'ENOENT' })
  if (process.platform !== 'win32') {
    await rm(join(remote.repo, 'npm-shrinkwrap.json'))
    await rm(join(remote.repo, 'package-lock.json'))
    await symlink('package.json', join(remote.repo, 'package-lock.json'))
    const linked = await remote.publish('0.4.0')
    await assert.rejects(acquire(linked, 'linked'), { code: 'SOURCE_LINK_FORBIDDEN' })
  }
})

test('cancels a held-open Git tag lookup and removes its scratch repository', { timeout: 15_000 }, async t => {
  const root = await scratch(t)
  const signal = new AbortController()
  const disconnected = Promise.withResolvers()
  const fixture = await gitHttpsFixture(t, root, {
    sendRefs(response) {
      response.once('close', disconnected.resolve)
      signal.abort()
    },
  })
  const remote = await fixture.addRepo('lookup')
  const previousCA = process.env.GIT_SSL_CAINFO
  process.env.GIT_SSL_CAINFO = fixture.cert
  t.after(() => {
    if (previousCA === undefined) delete process.env.GIT_SSL_CAINFO
    else process.env.GIT_SSL_CAINFO = previousCA
  })
  const scratchRepos = async () =>
    (await readdir(tmpdir())).filter(name => name.startsWith('arcadia-environment-git-')).sort()
  const before = await scratchRepos()
  await assert.rejects(
    acquireAuthorEnvironment(
      parseAuthorEnvironmentNpmSpec(`${recipe.name}@git+${remote.url}#semver:1.0.1`),
      join(root, 'cancelled'),
      {
        signal: AbortSignal.any([signal.signal, AbortSignal.timeout(5000)]),
      },
    ),
    { name: 'AbortError' },
  )
  await disconnected.promise
  assert.deepEqual(await scratchRepos(), before)
})

for (const cancel of [false, true])
  test(
    cancel
      ? 'cancels a held-open Git fetch with the caller signal'
      : 'terminates a Git fetch that exceeds the scratch disk budget before the pack finishes',
    { timeout: 15_000 },
    async t => {
      const root = await scratch(t)
      const disconnected = Promise.withResolvers()
      const controller = new AbortController()
      const fixture = await gitHttpsFixture(t, root, {
        sendPack(response, bytes) {
          if (bytes.length < 1024 * 1024) return response.end(bytes)
          response.once('close', () => disconnected.resolve())
          response.write(bytes.subarray(0, 1024 * 1024))
          if (cancel) controller.abort()
        },
      })
      const remote = await fixture.addRepo('training')
      const oldCA = process.env.GIT_SSL_CAINFO
      process.env.GIT_SSL_CAINFO = fixture.cert
      t.after(() => {
        if (oldCA === undefined) delete process.env.GIT_SSL_CAINFO
        else process.env.GIT_SSL_CAINFO = oldCA
      })
      // export-ignore makes the final archive tiny, so only the fetch budget can catch this blob.
      await writeFile(join(remote.repo, 'package.json'), JSON.stringify(recipe))
      await writeFile(join(remote.repo, '.gitattributes'), 'ignored.bin export-ignore\n')
      await writeFile(join(remote.repo, 'ignored.bin'), randomBytes(2 * 1024 * 1024))
      const oversized = await remote.publish('0.5.0')
      const destination = join(root, 'over-budget')
      const scratchRepos = async () =>
        (await readdir(tmpdir())).filter(name => name.startsWith('arcadia-environment-git-')).sort()
      const before = await scratchRepos()
      await assert.rejects(
        acquireAuthorEnvironment(
          parseAuthorEnvironmentNpmSpec(`${recipe.name}@git+${remote.url}#${oversized}`),
          destination,
          {
            maxGitBytes: cancel ? undefined : 64 * 1024,
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          },
        ),
        cancel ? { name: 'AbortError' } : { code: 'SOURCE_LIMIT' },
      )
      await assert.rejects(access(destination), { code: 'ENOENT' })
      await disconnected.promise
      assert.deepEqual(await scratchRepos(), before)
    },
  )

test('rejects a pack or a nonportable recipe before exposing a project', async t => {
  const root = await scratch(t)
  const invalid = join(root, 'missing.tgz')
  await mkdir(join(root, 'package'))
  await writeFile(join(root, 'package/data.json'), '{}')
  await create({ file: invalid, cwd: root, gzip: true }, ['package'])
  await assert.rejects(acquireAuthorEnvironment({ kind: 'archive', file: invalid }, join(root, 'rejected')), {
    code: 'ENVIRONMENT_PACKAGE_INVALID',
  })
  await assert.rejects(access(join(root, 'rejected')), { code: 'ENOENT' })
  for (const [manifest, code] of [
    [{ ...recipe, arcadiaEnvironment: undefined }, 'ENVIRONMENT_PACKAGE_REQUIRED'],
    [{ ...recipe, arcadia: { namespace: 'pack' } }, 'ENVIRONMENT_PACKAGE_REQUIRED'],
    [
      { ...recipe, arcadiaEnvironment: { ...recipe.arcadiaEnvironment, sources: ['local-pack'] } },
      'ENVIRONMENT_SOURCE_NOT_PORTABLE',
    ],
    [{ ...recipe, dependencies: { 'local-pack': 'file:candidates/nothing.tgz' } }, 'ENVIRONMENT_SOURCE_MISSING'],
    [{ ...recipe, engines: { arcadia: '<1.0.0' } }, 'ARCADIA_VERSION_INCOMPATIBLE'],
  ]) {
    const source = { kind: 'archive', file: await archive(root, manifest) }
    const dest = join(root, 'rejected')
    await assert.rejects(acquireAuthorEnvironment(source, dest), { code })
    await assert.rejects(access(dest), { code: 'ENOENT' })
  }
})

test('durably imports a recipe, preserves author edits on repeat, and scopes archive reads to the bound project', async t => {
  const root = await scratch(t)
  const project = join(root, 'author')
  await mkdir(project)
  await writeFile(join(project, 'package.json'), JSON.stringify(recipe))
  const workspace = await AuthorWorkspace.open(project, { watch: false })
  t.after(() => workspace.close())
  const file = await archive(project)
  const source = { kind: 'archive', file: file.slice(project.length + 1) }
  const input = { source, offline: true }
  const graph = t.mock.fn()
  const result = await installAuthorEnvironment(workspace, input, undefined, { graph })
  assert.equal(result.id, recipe.arcadiaEnvironment.id)
  assert.equal(result.reused, false)
  assert.equal(graph.mock.callCount(), 1)
  const reopened = await AuthorWorkspace.open(result.directory, { watch: false })
  try {
    assert.equal(reopened.projectKind, 'environment')
    assert.equal(reopened.readOnly, false)
    assert.ok((await findAuthorInstallation(result.directory, {}))?.directory.startsWith(result.directory + '/'))
    const original = await reopened.read('package.json')
    await reopened.write({ file: 'package.json', expectedVersion: original.version, text: original.text + '\n' })
  } finally {
    await reopened.close()
  }
  assert.deepEqual(await installAuthorEnvironment(workspace, input, undefined, { graph }), { ...result, reused: true })
  assert.equal(graph.mock.callCount(), 1)
  assert.ok((await readFile(join(result.directory, 'package.json'), 'utf8')).endsWith('\n\n'))
  assert.deepEqual(await readdir(join(workspace.root, '.arcadia', 'installed-environments')), [
    result.directory.split('/').at(-1),
  ])
  const outside = await archive(root)
  await symlink(outside, join(project, 'linked.tgz'))
  for (const file of ['linked.tgz', '../elsewhere.tgz', outside]) {
    await assert.rejects(installAuthorEnvironment(workspace, { source: { kind: 'archive', file }, offline: true }), {
      code: 'MATERIAL_PATH_ESCAPE',
    })
  }
})

test('lists live Workshop versions and installs an exact environment version only from a fresh index', async t => {
  const root = await scratch(t)
  const cache = join(root, 'npm-cache')
  const source = parseAuthorEnvironmentNpmSpec('@sample/training@1.0.1')
  const integrity = await primeCache(cache, source, await readFile(await archive(root)))
  await mkdir(join(root, 'owner'))
  await writeFile(join(root, 'owner/package.json'), JSON.stringify({ ...recipe, name: '@sample/owner' }))
  const owner = await AuthorWorkspace.open(join(root, 'owner'), { watch: false })
  t.after(() => owner.close())
  const project = (id, kind, name, source, tags = []) => ({
    id,
    kind,
    name,
    source,
    title: id,
    summary: id,
    authors: ['sample'],
    tags,
    official: false,
    featured: false,
  })
  let view = {
    registry: 'official',
    freshness: 'fresh',
    index: {
      type: 'index',
      spec: 2,
      registry: 'official',
      generatedAt: '2026-11-01T00:00:00.000Z',
      projects: [
        project('sample.training', 'environment', '@sample/training', { type: 'npm' }, ['practice']),
        project('sample.pets', 'package', '@sample/pets', { type: 'git', url: 'https://github.com/sample/pets' }),
      ],
      revocations: [
        { name: '@sample/training', version: '1.0.2', reason: 'broken', revokedAt: '2026-11-01T00:00:00.000Z' },
      ],
    },
  }
  const refreshes = []
  const versions = {
    '@sample/training': [{ version: '1.0.2' }, { version: '1.0.1' }],
    '@sample/pets': [{ version: '2.0.0', commit: 'a'.repeat(40) }],
  }
  const workshop = authorWorkshop(
    owner,
    () => ({
      async refresh() {
        refreshes.push(view.freshness)
        return view
      },
      cached: async () => ({ ...view, freshness: 'stale' }),
    }),
    async item => versions[item.name],
  )
  const listed = await workshop.list({ search: 'PRACTICE' })
  assert.equal(listed.freshness, 'stale')
  assert.deepEqual(
    listed.projects.map(item => [item.id, item.versions]),
    [['sample.training', undefined]],
  )
  assert.deepEqual((await workshop.list({ name: '@sample/training' })).projects[0].versions, [
    { version: '1.0.1', dependency: '1.0.1' },
  ])
  assert.deepEqual(
    (await workshop.list({ kind: 'package', name: '@sample/pets', refresh: true })).projects[0].versions,
    [{ version: '2.0.0', commit: 'a'.repeat(40), dependency: 'git+https://github.com/sample/pets.git#semver:2.0.0' }],
  )
  assert.deepEqual(refreshes, ['fresh'])

  const priorCache = process.env.npm_config_cache
  const priorOffline = process.env.npm_config_offline
  process.env.npm_config_cache = cache
  process.env.npm_config_offline = 'true'
  t.after(() => {
    if (priorCache === undefined) delete process.env.npm_config_cache
    else process.env.npm_config_cache = priorCache
    if (priorOffline === undefined) delete process.env.npm_config_offline
    else process.env.npm_config_offline = priorOffline
  })
  const installs = join(owner.root, '.arcadia/installed-environments')
  for (const [input, code] of [
    [{ name: '@sample/training', version: '1.0.2' }, 'WORKSHOP_RELEASE_REVOKED'],
    [{ name: '@sample/training', version: '^1.0.0' }, 'WORKSHOP_VERSION_INVALID'],
    [{ name: '@sample/other', version: '1.0.0' }, 'WORKSHOP_PROJECT_UNKNOWN'],
    [{ name: '@sample/pets', version: '2.0.0' }, 'WORKSHOP_KIND_MISMATCH'],
  ])
    await assert.rejects(workshop.installEnvironment(input), { code })
  view = { ...view, freshness: 'stale' }
  await assert.rejects(workshop.installEnvironment({ name: '@sample/training', version: '1.0.1' }), {
    code: 'WORKSHOP_INDEX_STALE',
  })
  assert.deepEqual(
    (await readdir(installs).catch(() => [])).filter(name => !name.startsWith('.')),
    [],
  )
  view = { ...view, freshness: 'fresh' }
  const selected = { name: '@sample/training', version: '1.0.1' }
  const installed = await workshop.installEnvironment(selected)
  assert.equal(installed.integrity, integrity)
  assert.equal(installed.registry, 'official')
  assert.ok(await findAuthorInstallation(installed.directory, {}))
  assert.deepEqual(await workshop.installEnvironment(selected), { ...installed, reused: true })
  view.index.revocations.push({ ...selected, reason: 'broken', revokedAt: '2026-11-02T00:00:00.000Z' })
  await assert.rejects(workshop.installEnvironment(selected), { code: 'WORKSHOP_RELEASE_REVOKED' })
})
