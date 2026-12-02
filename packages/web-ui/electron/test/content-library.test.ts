import { after, before, it } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { cp, mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ContentLibrary } from '../content-library.ts'
import { ManagedProjects } from '../../../content-dev/src/managed-projects.ts'
import { copyEnvironmentMember } from '../../../content-dev/src/environment-member-transfer.ts'
import { gitHttpsFixture } from '../../../content-dev/test/fixtures/git-https.mjs'
import { parseLockedGit } from '@arcadia-eternity/pack-loader/workshop'
import { inspectNpmProject } from '@arcadia-eternity/pack-loader/node'

const exec = promisify(execFile)

it('rejects transitive Git in real offline CLI staging without contacting the Git remote', async t => {
  const directory = await mkdtemp(join(root, 'offline-cli-'))
  const fixture = await gitHttpsFixture(t, directory)
  const remote = await fixture.addRepo('transitive')
  const cli = fileURLToPath(new URL('../../../../dist/cli.js', import.meta.url))
  const name = '@test/offline-root'
  const version = '1.0.0'
  const release = await fixture.addRepo('registry')
  await writeFile(join(remote.repo, 'package.json'), JSON.stringify({ name: 'transitive', version }))
  await remote.publish(version)
  await writeFile(
    join(release.repo, 'package.json'),
    JSON.stringify({ name, version, dependencies: { transitive: `git+${remote.url}#semver:${version}` } }),
  )
  const bytes = await release.archive(await release.publish(version))
  const tarball = `${fixture.origin}/@test/offline-root/-/offline-root-${version}.tgz`
  fixture.archives.set(new URL(tarball).pathname, bytes)
  fixture.archives.set(
    '/@test%2foffline-root',
    Buffer.from(
      JSON.stringify({
        name,
        'dist-tags': { latest: version },
        versions: {
          [version]: {
            name,
            version,
            dependencies: { transitive: `git+${remote.url}#semver:${version}` },
            dist: { tarball, integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') },
          },
        },
      }),
    ),
  )
  const env = {
    ...process.env,
    npm_config_registry: fixture.origin,
    npm_config_cache: join(directory, 'cache'),
    npm_config_cafile: fixture.cert,
    NODE_EXTRA_CA_CERTS: fixture.cert,
    GIT_SSL_CAINFO: fixture.cert,
  }
  await exec('npm', ['cache', 'add', tarball], { env })
  await exec('npm', ['view', name, 'version'], { env })
  const manager = new ContentLibrary({
    root: join(directory, 'library'),
    host: { status: () => ({ status: 'idle' }), retainedProjectDirectories: async () => [] },
    run: async (args, signal) => {
      assert.equal(args[2], 'stage')
      try {
        return JSON.parse((await exec(process.execPath, [cli, ...args, '--json'], { env, signal })).stdout)
      } catch (error) {
        const diagnostic = JSON.parse(error.stdout).diagnostics[0]
        throw Object.assign(new Error(diagnostic.message), { code: diagnostic.code })
      }
    },
  })
  try {
    assert.ok(fixture.requests.includes('/@test%2foffline-root'))
    await assert.rejects(
      manager.prepareEnvironmentProject(
        { id: 'offline', name: 'Offline', sources: [], packages: { [name]: version } },
        { offline: true },
      ),
      { code: 'INSTALL_SOURCE_OFFLINE' },
    )
    assert.deepEqual(
      fixture.requests.filter(path => path.startsWith('/test/transitive.git/')),
      [],
    )
  } finally {
    await manager.close()
  }
})

let root
before(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'arcadia-content-library-')))
})
after(async () => {
  await rm(root, { recursive: true, force: true })
})
async function fixture(name) {
  const directory = join(root, name),
    calls = []
  await mkdir(directory)
  const host = {
    status: () => ({ status: 'idle' }),
    retainedProjectDirectories: async () => [],
  }
  const run = async args => {
    calls.push(args)
    const dir = args[3]
    if (args[2] === 'stage') {
      const sources = args.includes('--package') ? args.slice(args.indexOf('--package') + 1) : []
      const packages = []
      const dependencies = {}
      for (const source of sources) {
        const data = source.startsWith('file:')
          ? JSON.parse(await readFile(resolve(dir, source.slice(5)), 'utf8'))
          : {
              name: source.slice(0, source.lastIndexOf('@')),
              version: source.slice(source.lastIndexOf('@') + 1),
              namespace: 'custom',
            }
        if (packages.some(pkg => pkg.manifest?.namespace === data.namespace)) throw new Error('NAMESPACE_CONFLICT')
        dependencies[data.name] = source
        const location = 'node_modules/' + data.name
        await mkdir(join(dir, location), { recursive: true })
        await writeFile(
          join(dir, location, 'package.json'),
          JSON.stringify({ name: data.name, version: data.version, author: '作者' }),
        )
        packages.push({
          name: data.name,
          version: data.version,
          location,
          integrity: data.version,
          dependencies: {},
          manifest: { projectId: data.namespace, namespace: data.namespace, effects: 'effects.js' },
          draft: {
            project: { title: data.title ?? data.name, description: '内容说明' },
            data: { species: [{ id: 'pet' }], skills: [{ id: 'skill' }], marks: [] },
          },
        })
      }
      await writeFile(join(dir, 'package.json'), JSON.stringify({ dependencies }))
      return { format: 'arcadia.npm-installation', packages }
    }
    return { format: 'ok' }
  }
  const manager = new ContentLibrary({
    root: join(directory, 'library'),
    packageUpdates: {
      catalogDigest: async directory => (await readFile(join(directory, 'package.json'))).toString('hex'),
    },
    host,
    run,
  })
  const file = async (id, version = '1.0.0', namespace = id) => {
    const path = join(directory, id + '-' + version + '.tgz')
    const name = id === 'base' ? '@arcadia-eternity/data-pack-base' : '@test/' + id
    await writeFile(path, JSON.stringify({ name, version, namespace, title: id }))
    return path
  }
  return { manager, host, run, calls, file, libraryRoot: join(directory, 'library') }
}
async function install(f, id = 'water', version = '1.0.0', namespace = id) {
  return f.manager.installFile(await f.file(id, version, namespace), true)
}
it('finds verified package files by hash before an environment is opened', async () => {
  const f = await fixture('media')
  try {
    const id = await install(f)
    const { directory } = await f.manager.authorProject(id)
    const project = resolve(directory, '../../..')
    const pkg = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
    const bytes = Buffer.from('installed media')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    await writeFile(
      join(project, 'package-lock.json'),
      JSON.stringify({
        packages: { 'node_modules/optional-missing': {}, ['node_modules/' + pkg.name]: {} },
      }),
    )
    await writeFile(
      join(directory, 'package.json'),
      JSON.stringify({ ...pkg, arcadia: { presentation: 'presentation.json' } }),
    )
    await writeFile(
      join(directory, 'presentation.json'),
      JSON.stringify({
        resources: [{ id: 'icon', kind: 'file', source: 'icon.png', sha256 }],
      }),
    )
    await writeFile(join(directory, 'icon.png'), bytes)
    assert.equal(await f.manager.hasInstalledMedia(sha256, bytes.length), true)
    assert.equal(await f.manager.hasInstalledMedia(sha256, bytes.length - 1), false)
    assert.deepEqual(await f.manager.installedMedia(sha256, bytes.length), bytes)
    assert.equal(await f.manager.installedMedia(sha256, bytes.length - 1), null)
    await writeFile(join(directory, 'icon.png'), 'modified')
    assert.equal(await f.manager.installedMedia(sha256, bytes.length), null)
  } finally {
    await f.manager.close()
  }
})

it('installs without selecting content and preserves user sources on uninstall', async () => {
  const f = await fixture('installation')
  try {
    const source = await f.file('water')
    const id = await f.manager.installFile(source, true)
    const [pkg] = (await f.manager.list()).packages
    assert.equal(pkg.id, id)
    assert.deepEqual(pkg.contentIds.species, ['water:pet'])
    assert.equal((await f.manager.list()).activeIds, undefined)
    const project = await f.manager.authorProject(id)
    const { directory } = project
    assert.deepEqual(project, { id, directory, name: pkg.name, readOnly: true, published: true })
    assert.equal(JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')).name, pkg.name)
    await assert.rejects(f.manager.authorProject('not-installed'), /未安装/)
    await assert.rejects(f.manager.installNpm('@test/water@latest'), /明确版本/)
    assert.equal(await f.manager.installFile(source), id)
    await writeFile(
      source,
      JSON.stringify({ name: pkg.name, version: pkg.version, namespace: 'changed', title: 'changed' }),
    )
    await assert.rejects(f.manager.installFile(source), /不同材料/)
    assert.equal((await f.manager.list()).packages.length, 1)
    await f.manager.uninstall(id)
    assert.equal((await f.manager.list()).packages.length, 0)
    assert.ok(await readFile(source))
    for (const name of [
      'stageFile',
      'stageNpm',
      'confirmInstall',
      'cancel',
      'planSelection',
      'applySelection',
      'setSelection',
      'start',
    ])
      assert.equal(f.manager[name], undefined)
  } finally {
    await f.manager.close()
  }
})
it('reads saved legacy choices for migration without resuming unfinished global selection writes', async () => {
  const f = await fixture('legacy-selection')
  f.manager.withDefaultArchive = async use => use(await f.file('base'))
  const base = (await f.manager.list()).packages[0]
  const custom = await install(f)
  await f.manager.close()
  const file = join(f.libraryRoot, 'library.json')
  const state = JSON.parse(await readFile(file, 'utf8'))
  state.version = 2
  state.goalRevision = 1
  state.activeGoalRevision = 0
  state.activeIds = [base.id, custom]
  state.activeProject = custom
  state.activeGraph = state.installed.find(entry => entry.id === custom).graph
  state.desiredIds = [base.id, custom]
  state.goalRevision++
  await writeFile(file, JSON.stringify(state))
  const restored = new ContentLibrary({ root: f.libraryRoot, run: f.run, host: f.host })
  try {
    await restored.resume()
    assert.equal((await restored.list()).activeIds, undefined)
    const old = await restored.acquireInitialEnvironment()
    await restored.retireLegacySelection()
    assert.equal(JSON.parse(await readFile(file, 'utf8')).legacySelection, undefined)
    const captured = await readFile(join(old.directory, 'package.json'), 'utf8')
    assert.ok(captured)
    await old.release()
    await restored.uninstall(custom)
    const fallback = await restored.acquireInitialEnvironment()
    assert.ok(await readFile(join(fallback.directory, 'package.json')))
    await fallback.release()
  } finally {
    await restored.close()
  }
})
it('keeps acquired environment projects until all runtime and server leases are released', async () => {
  const f = await fixture('environment-leases')
  try {
    await install(f, 'a')
    const lease = await f.manager.prepareEnvironmentProject(
      { packages: { '@test/a': '1.0.0' }, sources: [] },
      { offline: true },
    )
    const releaseServer = await f.manager.retainProjectDirectory(lease.directory)
    await lease.release()
    await f.manager.collectGarbage()
    assert.ok(await readFile(join(lease.directory, 'package.json')))
    await releaseServer()
    await f.manager.collectGarbage()
    await assert.rejects(readFile(join(lease.directory, 'package.json')), { code: 'ENOENT' })
    await assert.rejects(f.manager.prepareEnvironmentProject({ packages: {}, sources: ['@test/missing'] }), {
      code: 'INSTALL_SOURCE_NOT_REGISTERED',
    })
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(
      f.manager.prepareEnvironmentProject({ packages: {}, sources: [] }, { signal: controller.signal }),
    )
  } finally {
    await f.manager.close()
  }
})
it('accepts portable Workshop dependency specs and rejects unsafe environment sources', async () => {
  const f = await fixture('environment-specs')
  try {
    const controller = new AbortController()
    const accepted = new Error('validated dependency spec')
    controller.abort(accepted)
    for (const spec of [
      '>=1.0.0 <2.0.0',
      'git+https://example.com/org/pack.git#semver:^1.0.0',
      `git+https://example.com/org/pack.git#${'a'.repeat(40)}`,
      'https://example.com/releases/pack.tgz',
      'file:candidates/pack.tgz',
    ]) {
      await assert.rejects(
        f.manager.prepareEnvironmentProject({ packages: { '@test/a': spec } }, { signal: controller.signal }),
        error => error === accepted,
        spec,
      )
    }
    for (const spec of [
      'git+ssh://git@example.com/org/pack.git#semver:1.0.0',
      'git+https://example.com/org/pack.git#main',
      'git+https://user:secret@example.com/org/pack.git#semver:1.0.0',
      'https://user:secret@example.com/releases/pack.tgz',
      'file:candidates/../pack.tgz',
      'latest',
    ]) {
      await assert.rejects(f.manager.prepareEnvironmentProject({ packages: { '@test/a': spec } }), {
        message: '环境包配置无效',
      })
    }
  } finally {
    await f.manager.close()
  }
})
it(
  'preserves Git and archive sources across repeated installs and environment preparation',
  { timeout: 120_000 },
  async t => {
    const directory = await mkdtemp(join(root, 'environment-portable-'))
    const fixture = await gitHttpsFixture(t, directory)
    const gitPack = await fixture.addRepo('gitpack')
    const tarPack = await fixture.addRepo('tarpack')
    const gitName = '@test/gitpack'
    const tarName = '@test/tarpack'
    await writeFile(
      join(gitPack.repo, 'package.json'),
      JSON.stringify({
        name: gitName,
        version: '1.0.0',
        arcadia: { formatVersion: 1, projectId: 'gitpack', namespace: 'gitpack', content: 'content.json' },
      }),
    )
    await writeFile(
      join(gitPack.repo, 'content.json'),
      JSON.stringify({ data: { species: [], skills: [], marks: [], behaviors: [] } }),
    )
    await writeFile(
      join(tarPack.repo, 'package.json'),
      JSON.stringify({
        name: tarName,
        version: '2.0.0',
        arcadia: { formatVersion: 1, projectId: 'tarpack', namespace: 'tarpack', content: 'content.json' },
      }),
    )
    await writeFile(join(tarPack.repo, 'content.json'), await readFile(join(gitPack.repo, 'content.json')))
    const commit = await gitPack.publish('1.0.0')
    fixture.archives.set('/tarpack.tgz', await tarPack.archive(await tarPack.publish('2.0.0')))
    const npmrc = join(directory, 'test.npmrc')
    await writeFile(npmrc, `cafile=${fixture.cert}\nfetch-retries=0\n`)
    const testHome = join(directory, 'git-home')
    await mkdir(testHome)
    await writeFile(join(testHome, '.gitconfig'), `[http]\n\tsslCAInfo = ${fixture.cert}\n`)
    for (const key of ['HOME', 'USERPROFILE']) {
      const previous = process.env[key]
      process.env[key] = testHome
      t.after(() => {
        if (previous === undefined) delete process.env[key]
        else process.env[key] = previous
      })
    }
    const projects = (path, options) =>
      new ManagedProjects(path, { registry: fixture.origin, ...options, npmUserConfig: npmrc })
    const document = {
      schemaVersion: 2,
      id: 'portable',
      name: 'Portable',
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    }
    const gitSpec = `git+${gitPack.url}#semver:1.0.0`
    const manager = new ContentLibrary({
      root: join(directory, 'library'),
      host: { status: () => ({ status: 'idle' }), retainedProjectDirectories: async () => [] },
      run: async args => {
        if (args[2] === 'stage') {
          const installer = projects(join(directory, 'install'), { allowThirdPartyContent: true })
          try {
            const request = args[args.indexOf('--package') + 1]
            const separator = request.indexOf('@', 1)
            const name = request.slice(0, separator)
            const spec = request.slice(separator + 1)
            return await installer.prepareProject({ ...document, packages: { [name]: spec } }, {}, async staged => {
              await rm(args[3], { recursive: true })
              await (await import('node:fs/promises')).rename(staged, args[3])
              return inspectNpmProject(args[3])
            })
          } finally {
            await installer.close()
          }
        }
        assert.deepEqual(args.slice(0, 3), ['content', 'npm', 'approve'])
        return { format: 'ok' }
      },
      reviewInstall: () => true,
      createManagedProjects: projects,
    })
    try {
      const packages = { [gitName]: gitSpec, [tarName]: fixture.origin + '/tarpack.tgz' }
      const lease = await manager.prepareEnvironmentProject({
        schemaVersion: 2,
        id: 'portable',
        name: 'Portable',
        packages,
        sources: [],
        rules: { schemaVersion: 1 },
        requires: {},
      })
      try {
        const lock = JSON.parse(await readFile(join(lease.directory, 'package-lock.json'), 'utf8'))
        assert.deepEqual(lock.packages[''].dependencies, packages)
        assert.deepEqual(parseLockedGit(lock.packages[`node_modules/${gitName}`].resolved), {
          repository: gitPack.url.slice(0, -4),
          commit,
        })
        assert.equal(lock.packages[`node_modules/${tarName}`].resolved, packages[tarName])
        const alternate = await fixture.addRepo('alternate')
        await writeFile(join(alternate.repo, 'package.json'), await readFile(join(gitPack.repo, 'package.json')))
        await writeFile(join(alternate.repo, 'content.json'), await readFile(join(gitPack.repo, 'content.json')))
        const alternateCommit = await alternate.publish('1.0.0')
        const alternateTar = fixture.origin + '/alternate.tgz'
        fixture.archives.set('/alternate.tgz', fixture.archives.get('/tarpack.tgz'))
        const switches = projects(join(directory, 'pin-switches'), { allowThirdPartyContent: true })
        try {
          await switches.prepareProject(
            { ...document, packages: { [gitName]: `git+${alternate.url}#semver:1.0.0`, [tarName]: alternateTar } },
            { projectDirectory: lease.directory },
            async staged => {
              const next = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
              assert.deepEqual(parseLockedGit(next.packages[`node_modules/${gitName}`].resolved), {
                repository: alternate.url.slice(0, -4),
                commit: alternateCommit,
              })
              assert.equal(next.packages[`node_modules/${tarName}`].resolved, alternateTar)
            },
          )
          for (const file of ['package.json', 'package-lock.json']) {
            const path = join(lease.directory, file)
            const json = JSON.parse(await readFile(path, 'utf8'))
            ;(file === 'package.json' ? json : json.packages['']).optionalDependencies = { [tarName]: alternateTar }
            await writeFile(path, JSON.stringify(json))
          }
          await switches.prepareProject(
            { ...document, packages },
            { projectDirectory: lease.directory },
            async staged => {
              const next = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
              assert.equal(next.packages[`node_modules/${tarName}`].resolved, alternateTar)
            },
          )
        } finally {
          await switches.close()
        }
        // The existing Git pin must not satisfy an exact npm version when changing sources.
        const npmPath = '/@test/gitpack/-/gitpack-1.0.0.tgz'
        const npmArchive = await gitPack.archive(commit)
        fixture.archives.set(npmPath, npmArchive)
        const npmRelease = {
          name: gitName,
          version: '1.0.0',
          dist: {
            tarball: fixture.origin + npmPath,
            integrity: 'sha512-' + createHash('sha512').update(npmArchive).digest('base64'),
          },
        }
        fixture.archives.set(
          '/@test%2fgitpack',
          Buffer.from(
            JSON.stringify({ name: gitName, versions: { '1.0.0': npmRelease }, 'dist-tags': { latest: '1.0.0' } }),
          ),
        )
        const installer = projects(join(directory, 'registry-switch'), {
          allowThirdPartyContent: true,
          registry: fixture.origin,
        })
        try {
          await installer.prepareProject(
            { ...document, packages: { [gitName]: '1.0.0' } },
            { projectDirectory: lease.directory },
            async staged => {
              const next = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
              assert.equal(next.packages[`node_modules/${gitName}`].resolved, npmRelease.dist.tarball)
            },
          )
        } finally {
          await installer.close()
        }
      } finally {
        await lease.release()
      }
      const gitRequest = `${gitName}@${gitSpec}`
      const installed = await manager.installNpm(gitRequest)
      let verified = false
      assert.equal(
        await manager.installNpm(gitRequest, false, () => {
          verified = true
        }),
        installed,
      )
      assert.ok(verified)
      // The registry also publishes the same name/version, but from a different source.
      await assert.rejects(manager.installNpm(`${gitName}@1.0.0`), /不同材料/)
      const requests = fixture.requests.length
      assert.ok(requests > 0)
      const offline = await manager.prepareEnvironmentProject(
        { ...document, packages: {}, sources: [gitName] },
        { offline: true },
      )
      let secondCommit: string
      try {
        const helperName = '@test/helper'
        const helperRepo = await fixture.addRepo('helper')
        const helpers = []
        for (const version of ['1.0.0', '2.0.0']) {
          const path = `/helper-${version}.tgz`
          const manifest = JSON.stringify({ name: helperName, version })
          await writeFile(join(helperRepo.repo, 'package.json'), manifest)
          const archive = await helperRepo.archive(await helperRepo.publish(version))
          fixture.archives.set(path, archive)
          helpers.push({
            manifest,
            pin: {
              version,
              resolved: fixture.origin + path,
              integrity: 'sha512-' + createHash('sha512').update(archive).digest('base64'),
            },
          })
        }
        const [oldHelper, newHelper] = helpers
        const secondManifest = JSON.parse(await readFile(join(gitPack.repo, 'package.json'), 'utf8'))
        secondManifest.version = '1.1.0'
        secondManifest.dependencies = { [helperName]: newHelper.pin.resolved }
        await writeFile(join(gitPack.repo, 'package.json'), JSON.stringify(secondManifest))
        secondCommit = await gitPack.publish('1.1.0')
        await manager.installNpm(`${gitName}@git+${gitPack.url}#semver:1.1.0`, false)
        const otherGit = await fixture.addRepo('othergit')
        const otherName = '@test/othergit'
        await writeFile(
          join(otherGit.repo, 'package.json'),
          JSON.stringify({
            ...secondManifest,
            name: otherName,
            arcadia: { ...secondManifest.arcadia, projectId: 'othergit', namespace: 'othergit' },
          }),
        )
        await cp(join(gitPack.repo, 'content.json'), join(otherGit.repo, 'content.json'))
        const otherCommit = await otherGit.publish('1.1.0')
        await manager.installNpm(`${otherName}@git+${otherGit.url}#semver:1.1.0`, false)
        const lock = JSON.parse(await readFile(join(offline.directory, 'package-lock.json'), 'utf8'))
        assert.equal(parseLockedGit(lock.packages[`node_modules/${gitName}`].resolved)?.commit, commit)
        assert.equal(lock.packages[''].dependencies[gitName], gitSpec)
        for (const projectDirectory of [undefined, offline.directory]) {
          const numeric = await manager.prepareEnvironmentProject(
            { ...document, packages: { [gitName]: '1.0.0' } },
            { projectDirectory },
          )
          try {
            const next = JSON.parse(await readFile(join(numeric.directory, 'package-lock.json'), 'utf8'))
            assert.equal(next.packages[''].dependencies[gitName], '1.0.0')
            assert.equal(
              next.packages[`node_modules/${gitName}`].resolved,
              fixture.origin + '/@test/gitpack/-/gitpack-1.0.0.tgz',
            )
          } finally {
            await numeric.release()
          }
        }
        const registryPath = '/@test/tarpack/-/tarpack-2.0.0.tgz'
        const registryTar = fixture.archives.get('/tarpack.tgz')
        fixture.archives.set(registryPath, registryTar)
        fixture.archives.set(
          '/@test%2ftarpack',
          Buffer.from(
            JSON.stringify({
              name: tarName,
              versions: {
                '2.0.0': {
                  name: tarName,
                  version: '2.0.0',
                  dist: {
                    tarball: fixture.origin + registryPath,
                    integrity: 'sha512-' + createHash('sha512').update(registryTar).digest('base64'),
                  },
                },
              },
              'dist-tags': { latest: '2.0.0' },
            }),
          ),
        )
        const registryRequest = `${tarName}@2.0.0`
        const registryId = await manager.installNpm(registryRequest)
        assert.equal(await manager.installNpm(registryRequest), registryId)
        const cacheRoot = join(directory, 'offline-registry')
        const registryOptions = { allowThirdPartyContent: true, registry: fixture.origin }
        const online = projects(cacheRoot, registryOptions)
        const cached = projects(cacheRoot, { ...registryOptions, offline: true })
        const registryDoc = { ...document, packages: { [tarName]: '2.0.0' } }
        try {
          await online.prepareProject(registryDoc, {}, async () => {})
          const before = fixture.requests.length
          const seed = { projectDirectory: offline.directory }
          const assertRegistry = async staged => {
            const next = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
            assert.equal(next.packages[`node_modules/${tarName}`].resolved, fixture.origin + registryPath)
            return next
          }
          await cached.prepareProject(
            { ...registryDoc, packages: { ...registryDoc.packages, [gitName]: gitSpec } },
            seed,
            async staged => {
              assert.ok((await assertRegistry(staged)).packages[`node_modules/${gitName}`])
            },
          )
          const installedGit = join(offline.directory, 'node_modules', gitName)
          const installedManifest = await readFile(join(installedGit, 'package.json'))
          for (const missing of [false, true]) {
            if (missing) await rm(installedGit, { recursive: true })
            await cached.prepareProject(registryDoc, seed, async staged => {
              assert.equal((await assertRegistry(staged)).packages[`node_modules/${gitName}`], undefined)
            })
          }
          await (
            await import('node:fs/promises')
          ).cp(join(gitPack.repo, 'content.json'), join(offline.directory, 'node_modules', gitName, 'content.json'), {
            force: true,
          })
          await writeFile(join(installedGit, 'package.json'), installedManifest)
          assert.equal(fixture.requests.length, before)
        } finally {
          await online.close()
          await cached.close()
        }
        const helper = join(directory, 'local-helper.tgz')
        const helperBytes = fixture.archives.get('/tarpack.tgz')
        await writeFile(helper, helperBytes)
        const mixed = projects(join(directory, 'mixed'), {
          offline: true,
          allowThirdPartyContent: true,
          sources: { [tarName]: { kind: 'archive', file: helper } },
        })
        try {
          await mixed.prepareProject(
            { ...document, packages: { [gitName]: gitSpec }, sources: [tarName] },
            { projectDirectory: offline.directory },
            async staged => {
              const next = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
              const local = next.packages[`node_modules/${tarName}`]
              assert.match(local.resolved, /^file:candidates\/source-\d+-[a-f0-9]{64}\.tgz$/)
              const bytes = await readFile(join(staged, local.resolved.slice(5)))
              assert.equal(local.integrity, 'sha512-' + createHash('sha512').update(bytes).digest('base64'))
              const digest = createHash('sha256').update(bytes).digest('hex')
              assert.ok(local.resolved.endsWith(`-${digest}.tgz`))
              const stagedPin = local.resolved
              const replacement = `git+${gitPack.url}#${secondCommit}`
              for (const keepSibling of [true, false]) {
                const seed = await mkdtemp(join(directory, 'commit-switch-'))
                await cp(staged, seed, { recursive: true })
                const seedLock = structuredClone(next)
                const helper = keepSibling ? newHelper : oldHelper
                const helperPath = join(seed, 'node_modules', helperName)
                await mkdir(helperPath, { recursive: true })
                await writeFile(join(helperPath, 'package.json'), helper.manifest)
                seedLock.packages[`node_modules/${helperName}`] = helper.pin
                const exclusive = '@test/exclusive'
                const exclusivePath = join(seed, 'node_modules', exclusive)
                await mkdir(exclusivePath, { recursive: true })
                await writeFile(
                  join(exclusivePath, 'package.json'),
                  JSON.stringify({ name: exclusive, version: '1.0.0' }),
                )
                seedLock.packages[`node_modules/${exclusive}`] = { version: '1.0.0' }
                for (const name of [gitName, tarName]) {
                  const path = join(seed, 'node_modules', name, 'package.json')
                  const manifest = JSON.parse(await readFile(path, 'utf8'))
                  manifest.dependencies = { [helperName]: helper.pin.resolved }
                  if (name === gitName) manifest.dependencies[exclusive] = '1.0.0'
                  seedLock.packages[`node_modules/${name}`].dependencies = manifest.dependencies
                  await writeFile(path, JSON.stringify(manifest))
                }
                await writeFile(join(seed, 'package-lock.json'), JSON.stringify(seedLock))
                const packages = keepSibling
                  ? { [gitName]: replacement, [tarName]: stagedPin }
                  : { [gitName]: replacement }
                const beforeSwitch = fixture.requests.length
                const switched = await manager.prepareEnvironmentProject(
                  { ...document, packages },
                  { offline: true, projectDirectory: seed },
                )
                try {
                  const result = JSON.parse(await readFile(join(switched.directory, 'package-lock.json'), 'utf8'))
                  assert.deepEqual(result.packages[''].dependencies, packages)
                  assert.equal(
                    parseLockedGit(result.packages[`node_modules/${gitName}`].resolved)?.commit,
                    secondCommit,
                  )
                  assert.deepEqual(result.packages[`node_modules/${helperName}`], newHelper.pin)
                  assert.equal(result.packages[`node_modules/${exclusive}`], undefined)
                  await assert.rejects(readFile(join(switched.directory, 'node_modules', exclusive, 'package.json')), {
                    code: 'ENOENT',
                  })
                  assert.equal(
                    result.packages[`node_modules/${tarName}`]?.resolved,
                    keepSibling ? stagedPin : undefined,
                  )
                  if (keepSibling) assert.deepEqual(await readFile(join(switched.directory, stagedPin.slice(5))), bytes)
                  assert.equal(fixture.requests.length, beforeSwitch)
                } finally {
                  await switched.release()
                }
                if (!keepSibling) {
                  const added = await manager.prepareEnvironmentProject(
                    { ...document, packages: { [otherName]: `git+${otherGit.url}#${otherCommit}` } },
                    { offline: true, projectDirectory: seed },
                  )
                  try {
                    const { packages: pins } = JSON.parse(
                      await readFile(join(added.directory, 'package-lock.json'), 'utf8'),
                    )
                    assert.equal(parseLockedGit(pins[`node_modules/${otherName}`].resolved)?.commit, otherCommit)
                    assert.deepEqual(pins[`node_modules/${helperName}`], newHelper.pin)
                    assert.equal(pins[`node_modules/${gitName}`], undefined)
                    assert.equal(fixture.requests.length, beforeSwitch)
                  } finally {
                    await added.release()
                  }
                }
              }
              let aliasSeed: string | undefined
              for (const valid of [true, false]) {
                const incorrect = local.resolved.replace(digest, '0'.repeat(64))
                const sourcePath = valid ? local.resolved : incorrect
                if (!valid) {
                  await writeFile(join(staged, incorrect.slice(5)), bytes)
                  const manifestPath = join(staged, 'package.json')
                  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
                  manifest.dependencies[tarName] = incorrect
                  next.packages[''].dependencies[tarName] = incorrect
                  local.resolved = incorrect
                  await writeFile(manifestPath, JSON.stringify(manifest))
                  await writeFile(join(staged, 'package-lock.json'), JSON.stringify(next))
                }
                const destination = await mkdtemp(join(directory, 'member-transfer-'))
                const { archive } = await copyEnvironmentMember(staged, tarName, undefined, destination)
                assert.equal(archive, valid ? sourcePath.slice(5) : `candidates/${digest}.tgz`)
                const copied = JSON.parse(await readFile(join(destination, 'package-lock.json'), 'utf8'))
                const pin = copied.packages[`node_modules/${tarName}`]
                assert.equal(pin.resolved, 'file:' + archive)
                assert.equal(pin.integrity, 'sha512-' + createHash('sha512').update(bytes).digest('base64'))
                assert.deepEqual(await readFile(join(destination, archive)), bytes)
                if (!valid) aliasSeed = destination
              }
              const manifestPath = join(staged, 'package.json')
              const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
              manifest.dependencies[tarName] = stagedPin
              next.packages[''].dependencies[tarName] = stagedPin
              local.resolved = stagedPin
              await writeFile(manifestPath, JSON.stringify(manifest))
              await writeFile(join(staged, 'package-lock.json'), JSON.stringify(next))
              const merged = await mkdtemp(join(directory, 'member-alias-'))
              const { archive } = await copyEnvironmentMember(staged, tarName, aliasSeed!, merged)
              assert.equal(archive, `candidates/${digest}.tgz`)
              const mergedManifest = JSON.parse(await readFile(join(merged, 'package.json'), 'utf8'))
              const mergedLock = JSON.parse(await readFile(join(merged, 'package-lock.json'), 'utf8'))
              assert.equal(mergedManifest.dependencies[tarName], 'file:' + archive)
              assert.deepEqual(mergedLock.packages[''].dependencies, mergedManifest.dependencies)
              assert.deepEqual(mergedLock.packages[`node_modules/${tarName}`], {
                ...local,
                resolved: 'file:' + archive,
              })
              assert.deepEqual(await readdir(join(merged, 'candidates')), [`${digest}.tgz`])
              assert.deepEqual(await readFile(join(merged, archive)), bytes)
              const removed = '@test/removed'
              next.packages[''].dependencies[removed] = 'file:candidates/missing.tgz'
              next.packages[`node_modules/${removed}`] = { version: '1.0.0', resolved: 'file:candidates/missing.tgz' }
              manifest.dependencies[removed] = 'file:candidates/missing.tgz'
              await writeFile(manifestPath, JSON.stringify(manifest))
              await writeFile(join(staged, 'package-lock.json'), JSON.stringify(next))
              await mixed.prepareProject(
                { ...document, packages: { [gitName]: gitSpec, [tarName]: local.resolved } },
                { projectDirectory: staged },
                async prepared => {
                  const result = JSON.parse(await readFile(join(prepared, 'package-lock.json'), 'utf8'))
                  assert.equal(result.packages[`node_modules/${removed}`], undefined)
                  assert.equal(result.packages[`node_modules/${tarName}`].resolved, local.resolved)
                  assert.equal(parseLockedGit(result.packages[`node_modules/${gitName}`].resolved)?.commit, commit)
                },
              )
            },
          )
          const candidate = 'candidates/transitive.tgz'
          await mkdir(join(offline.directory, 'candidates'), { recursive: true })
          await writeFile(join(offline.directory, candidate), helperBytes)
          const source = join(offline.directory, 'node_modules', tarName)
          await mkdir(source, { recursive: true })
          for (const file of ['package.json', 'content.json'])
            await writeFile(join(source, file), await readFile(join(tarPack.repo, file)))
          const gitManifestPath = join(offline.directory, 'node_modules', gitName, 'package.json')
          const gitManifest = JSON.parse(await readFile(gitManifestPath, 'utf8'))
          gitManifest.dependencies = { [tarName]: '2.0.0' }
          await writeFile(gitManifestPath, JSON.stringify(gitManifest))
          lock.packages[`node_modules/${gitName}`].dependencies = gitManifest.dependencies
          lock.packages[`node_modules/${tarName}`] = {
            version: '2.0.0',
            resolved: 'file:' + candidate,
            integrity: 'sha512-' + createHash('sha512').update(helperBytes).digest('base64'),
          }
          await writeFile(join(offline.directory, 'package-lock.json'), JSON.stringify(lock))
          const retain = consume =>
            mixed.prepareProject(
              { ...document, packages: { [gitName]: gitSpec } },
              { projectDirectory: offline.directory },
              consume,
            )
          await retain(async staged => assert.deepEqual(await readFile(join(staged, candidate)), helperBytes))
          await writeFile(join(offline.directory, candidate), 'tampered')
          await assert.rejects(
            retain(() => assert.fail('tampered archive reused')),
            { code: 'SOURCE_INTEGRITY_MISMATCH' },
          )
          gitManifest.optionalDependencies = gitManifest.dependencies
          delete gitManifest.dependencies
          const gitPin = lock.packages[`node_modules/${gitName}`]
          gitPin.optionalDependencies = gitManifest.optionalDependencies
          delete gitPin.dependencies
          await writeFile(gitManifestPath, JSON.stringify(gitManifest))
          await writeFile(join(offline.directory, 'package-lock.json'), JSON.stringify(lock))
          const recover = () =>
            manager.prepareEnvironmentProject(
              { ...document, packages: { [gitName]: gitSpec } },
              { offline: true, projectDirectory: offline.directory },
            )
          const repaired = await recover()
          try {
            const next = JSON.parse(await readFile(join(repaired.directory, 'package-lock.json'), 'utf8'))
            assert.equal(parseLockedGit(next.packages[`node_modules/${gitName}`].resolved)?.commit, commit)
            assert.equal(next.packages[`node_modules/${tarName}`], undefined)
            await assert.rejects(readFile(join(repaired.directory, candidate)), { code: 'ENOENT' })
          } finally {
            await repaired.release()
          }
          const storedManifest = join(
            directory,
            'library',
            'projects',
            'content-' + installed.replaceAll('-', ''),
            'node_modules',
            gitName,
            'package.json',
          )
          const originalManifest = await readFile(storedManifest)
          await rm(storedManifest)
          try {
            await assert.rejects(recover(), { code: 'SOURCE_INTEGRITY_MISMATCH' })
          } finally {
            await writeFile(storedManifest, originalManifest)
          }
        } finally {
          await mixed.close()
        }
      } finally {
        await offline.release()
      }
      await assert.rejects(
        manager.prepareEnvironmentProject(
          { ...document, packages: { [gitName]: `git+${fixture.origin}/test/uninstalled.git#semver:1.0.0` } },
          { offline: true },
        ),
        { code: 'INSTALL_SOURCE_OFFLINE' },
      )
      const afterRegistry = fixture.requests.length
      const apply = () =>
        manager.prepareEnvironmentProject({ ...document, packages: { [gitName]: gitSpec } }, { offline: true })
      const project = join(directory, 'library', 'projects', 'content-' + installed.replaceAll('-', ''))
      const lockPath = join(project, 'package-lock.json')
      const original = await readFile(lockPath, 'utf8')
      const lock = JSON.parse(original)
      lock.packages[`node_modules/${gitName}`].resolved = `git+${gitPack.url}#${'a'.repeat(40)}`
      const shrinkwrap = join(project, 'npm-shrinkwrap.json')
      await writeFile(shrinkwrap, JSON.stringify(lock))
      await assert.rejects(apply(), { code: 'SOURCE_INTEGRITY_MISMATCH' })
      await rm(shrinkwrap)
      await writeFile(lockPath, JSON.stringify(lock))
      await assert.rejects(apply(), { code: 'SOURCE_INTEGRITY_MISMATCH' })
      await writeFile(lockPath, original)
      await writeFile(join(project, 'node_modules', gitName, 'extra.txt'), 'tampered')
      await assert.rejects(apply(), { code: 'SOURCE_INTEGRITY_MISMATCH' })
      assert.equal(fixture.requests.length, afterRegistry)

      await assert.rejects(manager.installNpm(gitRequest), /不同材料/)

      const beforeFallback = fixture.requests.length
      const fallback = await manager.prepareEnvironmentProject(
        { ...document, packages: { [gitName]: `git+${gitPack.url}#semver:^1.0.0` } },
        { offline: true },
      )
      try {
        const selected = JSON.parse(await readFile(join(fallback.directory, 'package-lock.json'), 'utf8'))
        assert.equal(parseLockedGit(selected.packages[`node_modules/${gitName}`].resolved)?.commit, secondCommit)
      } finally {
        await fallback.release()
      }
      await rm(project, { recursive: true })
      await assert.rejects(apply(), { code: 'INSTALL_SOURCE_OFFLINE' })
      assert.equal(fixture.requests.length, beforeFallback)
    } finally {
      await manager.close()
    }
  },
)
it('reports missing package files and allows removing a broken inactive installation without touching its source', async () => {
  const f = await fixture('missing-installation')
  const source = await f.file('water')
  const id = await install(f)
  const directory = join(f.libraryRoot, 'projects', 'content-' + id.replaceAll('-', ''))
  await rm(directory, { recursive: true })
  assert.match((await f.manager.list()).packages[0].error, /丢失/)
  await f.manager.uninstall(id)
  assert.equal((await f.manager.list()).packages.length, 0)
  assert.ok(await readFile(source))
})

it('rejects a persisted source path that escapes its managed installation', async () => {
  const f = await fixture('invalid-source')
  await install(f)
  const file = join(f.libraryRoot, 'library.json')
  const stored = JSON.parse(await readFile(file, 'utf8'))
  stored.installed[0].source.file = '../../outside.tgz'
  await writeFile(file, JSON.stringify(stored))
  const restored = new ContentLibrary({ root: f.libraryRoot, run: f.run, host: f.host })
  await assert.rejects(restored.list(), /格式不正确/)
})

it('cancels queued and running installation tasks and retries without changing enabled content', async () => {
  const f = await fixture('installation-tasks')
  const original = f.manager.run
  let block = true
  f.manager.run = async (args, signal) => {
    if (block && args[2] === 'stage')
      return new Promise((_resolve, reject) => {
        if (signal.aborted) reject(signal.reason)
        else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    return original(args, signal)
  }
  try {
    const first = f.manager.installFile(await f.file('water'), true)
    const firstRejected = assert.rejects(first)
    const second = f.manager.installFile(await f.file('fire'), true)
    const secondRejected = assert.rejects(second)
    const jobs = (await f.manager.list()).operations
    const running = jobs.find(job => job.status === 'running')
    const queued = jobs.find(job => job.status === 'queued')
    assert.ok(running)
    assert.ok(queued)
    f.manager.cancelInstall(queued.id)
    f.manager.cancelInstall(running.id)
    await Promise.all([firstRejected, secondRejected])
    assert.ok((await f.manager.list()).operations.every(job => job.status === 'cancelled'))
    assert.equal((await f.manager.list()).desiredIds, undefined)
    block = false
    await f.manager.retryInstall(running.id)
    const snapshot = await f.manager.list()
    assert.equal(snapshot.packages.length, 1)
    assert.equal(snapshot.operations[0].status, 'succeeded')
    assert.equal(snapshot.activeIds, undefined)
    f.manager.clearInstallTasks()
    assert.deepEqual((await f.manager.list()).operations, [])
  } finally {
    await f.manager.close()
  }
})
