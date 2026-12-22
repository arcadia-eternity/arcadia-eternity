import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:https'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile, readFile, access, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { create } from 'tar'
import { ContentWorkspace } from '../src/content-workspace.ts'
import { ManagedProjects } from '../src/managed-projects.ts'
import { fetchOfficialEnvironmentPackage, officialEnvironmentCatalog } from '../src/registry-releases.ts'
import { readInstalledOfficialEnvironments, stageOfficialEnvironmentPackages } from '../src/official-environments.ts'

test('the host selects environment packages independently of base metadata and restores old releases', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-host-recipes-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const name = '@arcadia-eternity/data-pack-base'
  const version = '6.7.1'
  await writeFile(join(root, 'package.json'), JSON.stringify({ name, version, arcadiaEnvironments: ['malicious'] }))
  const read = async (pkg, selected) => {
    const path = new URL(`../../../packs/${pkg.split('/')[1]}/package.json`, import.meta.url)
    const source = JSON.parse(await readFile(path, 'utf8'))
    return { ...source, version: selected, dependencies: { [name]: version, ...source.arcadiaShippedDependencies } }
  }
  const legacy = ['builtin-server', 'training-120']
  const selection = [...legacy, { id: 'random-battle', version: '8.0.2' }]
  await assert.rejects(
    officialEnvironmentCatalog(
      version,
      async (pkg, selected) => {
        const manifest = await read(pkg, selected)
        if (pkg.endsWith('random-battle')) manifest.dependencies['@arcadia-eternity/golden-zodiac-community'] = '0.1.3'
        return manifest
      },
      selection,
    ),
    /OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/,
  )
  for (const recipes of [legacy, selection]) {
    const directory = join(root, String(recipes.length))
    const catalog = await stageOfficialEnvironmentPackages(version, directory, read, recipes)
    assert.equal(catalog.packages.length, recipes.length)
    if (recipes === legacy) await rm(join(directory, 'environment-packages', 'selection.json'))
    assert.deepEqual(await readInstalledOfficialEnvironments(root, directory), catalog)
    if (recipes === selection) {
      assert.equal(catalog.packages.at(-1).version, '8.0.2')
      await rm(join(directory, 'environment-packages', '@arcadia-eternity/environment-random-battle/package.json'))
      await assert.rejects(readInstalledOfficialEnvironments(root, directory))
    }
  }
  await assert.rejects(
    officialEnvironmentCatalog(
      version,
      async (pkg, selected) => {
        const manifest = await read(pkg, selected)
        if (pkg.endsWith('random-battle')) manifest.dependencies[name] = '^6.0.0'
        return manifest
      },
      selection,
    ),
    /OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/,
  )
})

test('official environment metadata is fetched at the matching base release version', async t => {
  let requested
  t.mock.method(globalThis, 'fetch', async url => {
    requested = String(url)
    return Response.json({ name: '@arcadia-eternity/environment-default', version: '6.5.3' })
  })

  const manifest = await fetchOfficialEnvironmentPackage(
    '@arcadia-eternity/environment-default',
    '6.5.3',
    'https://registry.example.test/',
  )

  assert.equal(requested, 'https://registry.example.test/%40arcadia-eternity%2Fenvironment-default/6.5.3')
  assert.equal(manifest.version, '6.5.3')
})

test('official environment catalogs reject manifests from a different base release', async () => {
  const manifests = new Map()
  for (const suffix of ['default', 'training-120']) {
    const path = new URL(`../../../packs/environment-${suffix}/package.json`, import.meta.url)
    manifests.set(`@arcadia-eternity/environment-${suffix}`, JSON.parse(await readFile(path, 'utf8')))
  }
  manifests.get('@arcadia-eternity/environment-training-120').version = '6.5.2'

  await assert.rejects(
    officialEnvironmentCatalog('6.5.3', async name => manifests.get(name)),
    /OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/,
  )
})

test('editing dependencies updates the persistent npm project and its lockfile', { timeout: 60000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-managed-registry-'))
  let workspace, projects, server
  t.after(async () => {
    await projects?.close()
    await workspace?.close()
    if (server?.listening) {
      server.closeAllConnections()
      await new Promise((resolve, reject) => server.close(error => (error ? reject(error) : resolve())))
    }
    await rm(root, { recursive: true, force: true })
  })
  const key = join(root, 'key.pem'),
    cert = join(root, 'cert.pem')
  const config = join(root, 'openssl.conf')
  await writeFile(
    config,
    '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,digitalSignature,keyEncipherment\n',
  )
  await promisify(execFile)(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', key, '-out', cert, '-config', config],
    { timeout: 10000 },
  )
  const archives = new Map()
  for (const [name, version] of [
    ['registry-probe', '1.0.0'],
    ['registry-probe', '1.1.0'],
    ['registry-probe', '2.0.0'],
    ['registry-extra', '1.0.0'],
  ]) {
    const cwd = join(root, `${name}-${version}`)
    await mkdir(join(cwd, 'package'), { recursive: true })
    await writeFile(
      join(cwd, 'package/package.json'),
      JSON.stringify({
        name,
        version,
        scripts: { postinstall: 'node -e "throw new Error(\'author script executed\')"' },
      }),
    )
    await writeFile(join(cwd, 'package/content.json'), JSON.stringify({ power: version === '1.0.0' ? 40 : 99 }))
    await writeFile(join(cwd, 'package/index.js'), 'throw new Error("module must never execute")')
    const file = join(cwd, 'package.tgz')
    await create({ cwd, file, gzip: true, portable: true }, ['package'])
    archives.set(`/${name}-${version}.tgz`, await readFile(file))
  }
  const requests = []
  let origin
  let advertisedTarball
  let releaseUpdate = false
  let shasumOnly = false
  let advertisedShasum
  server = createServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
    requests.push(request.url)
    const { pathname } = new URL(request.url, origin)
    const name = pathname.split('/').at(-1)
    if (name === 'registry-probe' || name === 'registry-extra') {
      const installations = Object.fromEntries(
        [...archives]
          .filter(([path]) => path.startsWith(`/${name}-`))
          .flatMap(([path, bytes]) => {
            const version = path.slice(name.length + 2, -4)
            if (!releaseUpdate && version === '1.1.0') return []
            return [
              [
                version,
                {
                  name,
                  version,
                  dist: {
                    tarball: advertisedTarball ?? origin + path,
                    ...(shasumOnly
                      ? { shasum: advertisedShasum ?? createHash('sha1').update(bytes).digest('hex') }
                      : { integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') }),
                  },
                },
              ],
            ]
          }),
      )
      response.setHeader('content-type', 'application/json')
      response.end(
        JSON.stringify({ name, versions: installations, 'dist-tags': { latest: Object.keys(installations).at(-1) } }),
      )
      return
    }
    const archive = archives.get(pathname)
    if (!archive) {
      response.statusCode = 404
      response.end()
      return
    }
    response.setHeader('content-type', 'application/octet-stream')
    response.end(archive)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  origin = 'https://localhost:' + server.address().port
  const npmrc = join(root, 'test.npmrc')
  await writeFile(npmrc, 'cafile=' + cert + '\nstrict-ssl=true\nfetch-retries=0\n')
  await writeFile(npmrc + '.global', '')
  workspace = await ContentWorkspace.open(join(root, 'workspace'))
  const options = {
    registry: origin,
    npmUserConfig: npmrc,
    allowThirdPartyContent: true,
    timeoutMs: 20000,
  }
  projects = new ManagedProjects(join(root, 'projects'), options)
  const document = {
    schemaVersion: 1,
    id: 'main',
    name: 'Registry test',
    packages: { 'registry-probe': '1.0.0' },
    sources: [],
  }
  let draft = await workspace.saveDraft({ document, expectedRevision: null })
  const validate = async ({ directory }) => {
    const installed = JSON.parse(await readFile(join(directory, 'node_modules/registry-probe/package.json'), 'utf8'))
    const data = JSON.parse(await readFile(join(directory, 'node_modules/registry-probe/content.json'), 'utf8'))
    const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'))
    assert.equal(lock.packages['node_modules/registry-probe'].version, installed.version)
    assert.match(lock.packages['node_modules/registry-probe'].integrity, /^sha512-/)
    await assert.rejects(access(join(directory, 'node_modules/registry-probe/executed')))
    return {
      contentRevision: 'probe:' + installed.version + ':' + data.power,
      packages: [{ name: installed.name, version: installed.version }],
    }
  }
  const first = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'main', expectedRevision: draft.revision },
    validate,
  )
  draft = await workspace.getDraft('main')
  draft = await workspace.saveDraft({
    document: { ...document, packages: { 'registry-probe': '2.0.0' } },
    expectedRevision: draft.revision,
  })
  const second = await projects.prepareEnvironment(
    workspace,
    { environmentId: 'main', expectedRevision: draft.revision },
    validate,
  )
  assert.equal(first.contentRevision, 'probe:1.0.0:40')
  assert.equal(second.contentRevision, 'probe:2.0.0:99')
  assert.equal(first.installationId, second.installationId)
  assert.equal(
    JSON.parse(await readFile(join(first.directory, 'node_modules/registry-probe/content.json'), 'utf8')).power,
    99,
  )
  assert.equal(
    JSON.parse(await readFile(join(second.directory, 'node_modules/registry-probe/content.json'), 'utf8')).power,
    99,
  )
  assert.ok(requests.includes('/registry-probe-1.0.0.tgz'))
  assert.ok(requests.includes('/registry-probe-2.0.0.tgz'))
  assert.equal((await workspace.listInstallations()).length, 1)

  const offline = new ManagedProjects(join(root, 'projects'), { ...options, offline: true })
  t.after(() => offline.close())
  const beforeOffline = requests.length
  await offline.prepareProject(document, {}, async directory => {
    const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'))
    assert.equal(lock.packages['node_modules/registry-probe'].resolved, origin + '/registry-probe-1.0.0.tgz')
  })
  assert.equal(requests.length, beforeOffline)

  const seed = join(root, 'wrong-integrity')
  await mkdir(seed)
  const manifest = await readFile(join(second.directory, 'package.json'))
  const lock = JSON.parse(await readFile(join(second.directory, 'package-lock.json'), 'utf8'))
  lock.packages['node_modules/registry-probe'].integrity = 'sha512-' + Buffer.alloc(64).toString('base64')
  await writeFile(join(seed, 'package.json'), manifest)
  await writeFile(join(seed, 'package-lock.json'), JSON.stringify(lock))
  await assert.rejects(
    projects.prepareProject({ ...document, packages: { 'registry-probe': '2.0.0' } }, { projectDirectory: seed }, () =>
      assert.fail('accepted a lock integrity that disagrees with registry metadata'),
    ),
    { code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH' },
  )

  advertisedTarball = origin.replace('localhost', '127.0.0.1') + '/registry-probe-1.0.0.tgz'
  const foreign = new ManagedProjects(join(root, 'foreign'), options)
  t.after(() => foreign.close())
  const beforeForeign = requests.length
  await assert.rejects(
    foreign.prepareProject(document, {}, () => assert.fail('accepted a tarball from another registry origin')),
    { code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH' },
  )
  assert.ok(requests.slice(beforeForeign).includes('/registry-probe'))
  assert.equal(
    requests.slice(beforeForeign).some(path => path.endsWith('.tgz')),
    false,
  )

  advertisedTarball = origin + '/registry-probe-1.0.0.tgz'
  const mirrorOptions = { ...options, registry: origin + '/mirror/' }
  const mirror = new ManagedProjects(join(root, 'mirror'), mirrorOptions)
  const offlineMirror = new ManagedProjects(join(root, 'mirror'), { ...mirrorOptions, offline: true })
  t.after(() => Promise.all([mirror.close(), offlineMirror.close()]))
  const beforeMirror = requests.length
  const prepareMirror = installer =>
    installer.prepareProject(document, {}, () => assert.fail('accepted a tarball outside the registry prefix'))
  await assert.rejects(prepareMirror(mirror), { code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH' })
  assert.ok(requests.slice(beforeMirror).includes('/mirror/registry-probe'))
  assert.equal(
    requests.slice(beforeMirror).some(path => path.endsWith('.tgz')),
    false,
  )
  const beforeOfflineMirror = requests.length
  await assert.rejects(prepareMirror(offlineMirror), { code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH' })
  assert.equal(requests.length, beforeOfflineMirror)

  const registryClient = label => {
    const directory = join(root, label)
    const online = new ManagedProjects(directory, options)
    const cached = new ManagedProjects(directory, { ...options, offline: true })
    t.after(() => Promise.all([online.close(), cached.close()]))
    return { online, cached }
  }
  const capture = async (directory, label) => {
    const projectDirectory = join(root, label)
    await mkdir(projectDirectory)
    for (const file of ['package.json', 'package-lock.json'])
      await writeFile(join(projectDirectory, file), await readFile(join(directory, file)))
    return { projectDirectory }
  }
  const readPins = async directory => JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8')).packages
  const probe = 'node_modules/registry-probe'
  advertisedTarball = undefined
  const range = { ...document, packages: { 'registry-probe': '^1.0.0' } }
  const pinned = await projects.prepareProject(range, {}, async directory => {
    assert.equal((await readPins(directory))[probe].version, '1.0.0')
    return capture(directory, 'pinned-range')
  })
  releaseUpdate = true
  const { online: updated } = registryClient('updated')
  const expanded = { ...range, packages: { ...range.packages, 'registry-extra': '1.0.0' } }
  await updated.prepareProject(expanded, {}, async directory => {
    assert.equal((await readPins(directory))[probe].version, '1.1.0')
  })
  await updated.prepareProject(expanded, pinned, async directory => {
    const pins = await readPins(directory)
    assert.deepEqual(pins[probe], (await readPins(pinned.projectDirectory))[probe])
    assert.equal(pins['node_modules/registry-extra'].version, '1.0.0')
  })

  advertisedTarball = origin + '/registry-probe-1.0.0.tgz?revision=2'
  const { online: query, cached: cachedQuery } = registryClient('query')
  const querySeed = await query.prepareProject(document, {}, async directory => {
    assert.equal((await readPins(directory))[probe].resolved, advertisedTarball)
    return capture(directory, 'query-seed')
  })
  const beforeQueryReplay = requests.length
  await cachedQuery.prepareProject(document, {}, async directory => {
    assert.equal((await readPins(directory))[probe].resolved, advertisedTarball)
  })
  await cachedQuery.prepareProject(document, querySeed, async directory => {
    assert.equal((await readPins(directory))[probe].resolved, origin + '/registry-probe-1.0.0.tgz?revision=2')
  })
  assert.equal(requests.length, beforeQueryReplay)
  advertisedTarball = origin + '/registry-probe-1.0.0.tgz?revision=3'
  await assert.rejects(
    query.prepareProject(document, querySeed, () => assert.fail('accepted a different query')),
    {
      code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH',
    },
  )

  advertisedTarball = undefined
  shasumOnly = true
  const { online: legacy } = registryClient('legacy')
  const legacySeed = await legacy.prepareProject(document, {}, async directory => {
    const digest = createHash('sha1').update(archives.get('/registry-probe-1.0.0.tgz')).digest('base64')
    assert.equal((await readPins(directory))[probe].integrity, 'sha1-' + digest)
    return capture(directory, 'legacy-seed')
  })
  advertisedShasum = '0'.repeat(40)
  await assert.rejects(
    legacy.prepareProject(document, legacySeed, () => assert.fail('accepted a different shasum')),
    {
      code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH',
    },
  )
})

test('each official recipe selects its own compatible release and persists the selection offline', async t => {
  const { discoverOfficialRecipes } = await import('../src/registry-releases.ts')
  const root = await mkdtemp(join(tmpdir(), 'independent-recipes-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const base = '@arcadia-eternity/data-pack-base'
  const version = '7.3.0'
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: base, version }))
  const expected = ['7.4.1', '8.0.0', '7.3.2']
  const responses = new Map()
  for (const [index, suffix] of ['default', 'training-120', 'random-battle'].entries()) {
    const source = JSON.parse(
      await readFile(new URL('../../../packs/environment-' + suffix + '/package.json', import.meta.url), 'utf8'),
    )
    const { name } = source
    const release = {
      ...source,
      version: expected[index],
      dependencies: { [base]: version, ...source.arcadiaShippedDependencies },
    }
    const url = 'https://registry.npmjs.org/' + encodeURIComponent(name)
    responses.set(url, {
      name,
      'dist-tags': { latest: '9.0.0' },
      versions: {
        [release.version]: release,
        '8.1.0': { ...release, version: '8.1.0', deprecated: 'withdrawn' },
        '8.2.0': { ...release, version: '8.2.0', engines: { arcadia: '^99.0.0' } },
        '9.0.0': { ...release, version: '9.0.0', dependencies: { [base]: '7.4.0' } },
      },
    })
    responses.set(url + '/' + release.version, release)
  }
  t.mock.method(globalThis, 'fetch', async url => Response.json(responses.get(url)))
  const { selected, read } = await discoverOfficialRecipes(version)
  assert.deepEqual(
    selected.map(row => row.version),
    expected,
  )
  const catalog = await stageOfficialEnvironmentPackages(version, root, read, selected)
  responses.clear()
  assert.deepEqual(await readInstalledOfficialEnvironments(root, root), catalog)
})

test('a new recipe needs approval from the official namespace even when using a mirror', async t => {
  const { fetchOfficialEnvironmentCatalog } = await import('../src/registry-releases.ts')
  const { loadOfficialApproval } = await import('@arcadia-eternity/pack-loader/browser-install')
  const base = '@arcadia-eternity/data-pack-base'
  const responses = new Map()
  const { canonical } = await import('@arcadia-eternity/pack-loader/native')
  for (const suffix of ['default', 'training-120']) {
    const recipe = JSON.parse(
      await readFile(new URL('../../../packs/environment-' + suffix + '/package.json', import.meta.url), 'utf8'),
    )
    recipe.dependencies = { [base]: '7.3.0', ...recipe.arcadiaShippedDependencies }
    recipe.version = '7.6.1'
    if (suffix === 'default') {
      recipe.arcadiaEnvironment.name = '独立环境测试'
      recipe.arcadiaApproval.digest = createHash('sha256')
        .update(
          canonical({ ...recipe.arcadiaEnvironment, packages: { ...recipe.dependencies, [base]: 'workspace:*' } }),
        )
        .digest('hex')
    }
    responses.set(encodeURIComponent(recipe.name) + '/7.6.1', recipe)
  }
  let approved = false
  t.mock.method(globalThis, 'fetch', async url => {
    const target = new URL(url)
    if (target.host === 'registry.npmjs.org' && !approved) return new Response(null, { status: 404 })
    const data = responses.get(target.pathname.slice(1))
    return data ? Response.json(data) : new Response(null, { status: 404 })
  })
  const fetchCatalog = () =>
    fetchOfficialEnvironmentCatalog(
      '7.3.0',
      'https://mirror.test/',
      undefined,
      ['builtin-server', 'training-120'].map(id => ({ id, version: '7.6.1' })),
    )
  await assert.rejects(loadOfficialApproval('@someone/environment-default', '7.6.1'), /INVALID_OFFICIAL_RELEASE/)
  await assert.rejects(fetchCatalog(), /OFFICIAL_RELEASE_UNAVAILABLE/)
  approved = true
  assert.equal((await fetchCatalog()).environments[0].name, '独立环境测试')
})

test('a corrupt community archive cannot authorize a new environment or replace bundled pins', async t => {
  const { loadOfficialApproval } = await import('@arcadia-eternity/pack-loader/browser-install')
  const { matchesShippedRecipe, readShippedPacks } = await import('@arcadia-eternity/pack-loader/node')
  const { canonical } = await import('@arcadia-eternity/pack-loader/native')
  const recipe = JSON.parse(
    await readFile(new URL('../../../packs/environment-default/package.json', import.meta.url), 'utf8'),
  )
  const root = await mkdtemp(join(tmpdir(), 'approved-recipe-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const base = '@arcadia-eternity/data-pack-base'
  const previous = { [base]: recipe.arcadiaBaseVersion, ...recipe.arcadiaShippedDependencies }
  const pin = recipe.arcadiaApproval.packages[0]
  const [pack] = await readShippedPacks(previous)
  const version = '0.999.9'
  const manifest = JSON.parse(new TextDecoder().decode(pack.files.get('package.json')))
  assert.equal(manifest.name, pin.name)
  manifest.version = version
  await mkdir(join(root, 'package'))
  await writeFile(join(root, 'package', 'package.json'), JSON.stringify(manifest))
  const artifact = manifest.arcadia.effectArtifact
  await mkdir(join(root, 'package', 'dist'))
  await writeFile(join(root, 'package', artifact), pack.files.get(artifact))
  await create({ cwd: root, gzip: true, file: join(root, 'release.tgz') }, [
    'package/package.json',
    'package/' + artifact,
  ])
  const bytes = await readFile(join(root, 'release.tgz'))
  pin.resolved = pin.resolved.replaceAll(pin.version, version)
  pin.version = version
  pin.integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  recipe.version = '7.999.1'
  recipe.dependencies = { ...previous, [pin.name]: version }
  const document = { ...recipe.arcadiaEnvironment, packages: recipe.dependencies }
  recipe.arcadiaApproval.digest = createHash('sha256')
    .update(canonical({ ...document, packages: { ...recipe.dependencies, [base]: 'workspace:*' } }))
    .digest('hex')
  let damaged = true
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === pin.resolved) return new Response(damaged ? bytes.subarray(1) : bytes)
    assert.equal(url, 'https://registry.npmjs.org/' + encodeURIComponent(recipe.name) + '/' + recipe.version)
    return Response.json(recipe)
  })
  const load = () => loadOfficialApproval(recipe.name, recipe.version)
  await assert.rejects(load(), /SHIPPED_INTEGRITY_MISMATCH/)
  assert.equal(await matchesShippedRecipe(document), false)
  damaged = false
  await load()
  assert.equal(await matchesShippedRecipe(document), true)
  assert.equal((await readShippedPacks(document.packages))[0].version, version)
  assert.equal((await readShippedPacks(previous))[0].version, previous[pin.name])
})
