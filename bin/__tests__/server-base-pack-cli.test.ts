import { channelUrl, recipeIdentity } from '../../packages/content-dev/src/release-channels'
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { administrator, catalog, command, directories, start, stop, type Server } from './server-cli-fixture'

it('applies the bundled base from local files even when the registry is unreachable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-local-base-'))
  directories.push(directory)
  const running = await start(directory, ['--npm-registry', 'https://127.0.0.1:1'])
  const request = await administrator(running.origin, directory)
  const server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  const path = `/workspaces/${server.workspaceId}/environments`
  const before = await request<{ environments: { builtin?: boolean; document: { id: string }; revision: string }[] }>(
    path,
  )
  const builtin = before.environments.find(env => env.builtin)!
  const custom = { ...builtin.document, id: 'local-base', name: '本地基础包' }
  const rejected = await request(
    path + '/apply',
    'POST',
    { document: { ...builtin.document, name: custom.name }, expectedRevision: builtin.revision },
    undefined,
    409,
  )
  expect(rejected).toMatchObject({ error: { code: 'ENVIRONMENT_READ_ONLY' } })
  const operation = await request<{ id: string }>(
    path + '/apply',
    'POST',
    {
      document: custom,
      expectedRevision: null,
    },
    undefined,
    202,
  )
  await expect
    .poll(async () => (await request<{ status: string }>(`/operations/${operation.id}`)).status, { timeout: 60_000 })
    .toBe('succeeded')
  const after = await request<typeof before>(path)
  expect(after.environments).toContainEqual(builtin)
  expect(after.environments.find(env => env.document.id === custom.id)?.document).toEqual(custom)
  expect(await catalog(running.origin)).toHaveLength(3)
}, 90_000)

it('repairs official installations on restart and preserves a custom base pin offline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-base-upgrade-'))
  directories.push(directory)
  let running = await start(directory, ['--npm-registry', 'https://127.0.0.1:1'])
  let request = await administrator(running.origin, directory)
  const server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  const path = `/workspaces/${server.workspaceId}/environments`
  const before = await request<{
    environments: { document: { id: string; packages: Record<string, string> }; revision: string }[]
  }>(path)
  const document = before.environments[0].document
  const base = '@arcadia-eternity/data-pack-base'
  const currentVersion = document.packages[base]
  const operation = await request<{ id: string }>(
    path + '/apply',
    'POST',
    {
      document: { ...document, id: 'custom', name: 'Keep this environment', packages: { [base]: currentVersion } },
      expectedRevision: null,
    },
    undefined,
    202,
  )
  await expect
    .poll(async () => (await request<{ status: string }>(`/operations/${operation.id}`)).status, { timeout: 60_000 })
    .toBe('succeeded')
  await stop(running.child)
  for (const id of [document.id, 'custom']) {
    const project = join(directory, 'workspace/environments', id)
    const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
    const lock = JSON.parse(await readFile(join(project, 'package-lock.json'), 'utf8'))
    const pkg = JSON.parse(await readFile(join(project, 'node_modules', base, 'package.json'), 'utf8'))
    manifest.dependencies[base] = '0.0.1'
    lock.packages[''].dependencies[base] = '0.0.1'
    lock.packages['node_modules/' + base].version = '0.0.1'
    pkg.version = '0.0.1'
    await writeFile(join(project, 'package.json'), JSON.stringify(manifest))
    await writeFile(join(project, 'package-lock.json'), JSON.stringify(lock))
    await writeFile(join(project, 'node_modules', base, 'package.json'), JSON.stringify(pkg))
  }
  running = await start(directory, ['--npm-registry', 'https://127.0.0.1:1'])
  request = await administrator(running.origin, directory)
  const after = await request<{
    environments: { document: { id: string; name: string; packages: Record<string, string> } }[]
  }>(path)
  expect(after.environments.map(item => item.document.id).sort()).toEqual(
    [...before.environments.map(item => item.document.id), 'custom'].sort(),
  )
  expect(after.environments.find(item => item.document.id === 'custom')?.document.name).toBe('Keep this environment')
  for (const { document: env } of after.environments)
    expect(env.packages[base]).toBe(env.id === 'custom' ? '0.0.1' : currentVersion)
  expect(await catalog(running.origin)).toHaveLength(3)
}, 150_000)

it('starts the exact base in an external npm project offline', async () => {
  const { cp } = await import('node:fs/promises')
  const { withShippedEnvironmentProject } = await import('@arcadia-eternity/pack-loader/node')
  const root = await mkdtemp(join(tmpdir(), 'arcadia-external-base-upgrade-'))
  directories.push(root)
  const project = join(root, 'project')
  await withShippedEnvironmentProject(resolve('packs/base'), source => cp(source, project, { recursive: true }))
  const base = '@arcadia-eternity/data-pack-base'
  const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
  const lock = JSON.parse(await readFile(join(project, 'package-lock.json'), 'utf8'))
  const pkg = JSON.parse(await readFile(join(project, 'node_modules', base, 'package.json'), 'utf8'))
  manifest.dependencies[base] = '0.0.1'
  lock.packages[''].dependencies[base] = '0.0.1'
  lock.packages['node_modules/' + base].version = '0.0.1'
  pkg.version = '0.0.1'
  await writeFile(join(project, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(project, 'package-lock.json'), JSON.stringify(lock))
  await writeFile(join(project, 'node_modules', base, 'package.json'), JSON.stringify(pkg))
  const running = await start(join(root, 'server'), ['--npm-project', project, '--npm-registry', 'https://127.0.0.1:1'])
  expect(
    (await catalog(running.origin)).find(item => item.isDefault)!.packages.find(item => item.name === base)?.version,
  ).toBe('0.0.1')
  expect(JSON.parse(await readFile(join(project, 'package.json'), 'utf8')).dependencies[base]).toBe('0.0.1')
}, 60_000)

async function buildOfficialRelease(source: string) {
  const { withShippedCatalogArchive, withShippedEnvironmentProject } =
    await import('@arcadia-eternity/pack-loader/node')
  const name = '@arcadia-eternity/data-pack-base'
  await withShippedEnvironmentProject(resolve('packs/base'), project =>
    cp(join(project, 'node_modules', name), source, { recursive: true }),
  )
  const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
  const shipped: string = manifest.version
  const [major, minor, patch] = shipped.split('.').map(Number)
  const version = `${major}.${minor}.${patch + 1}`
  const url = 'https://registry.npmjs.org/' + name + '/-/data-pack-base-' + version + '.tgz'
  manifest.version = version
  manifest.engines = { arcadia: '*' }
  await writeFile(join(source, 'package.json'), JSON.stringify(manifest))
  const recipes: Record<string, unknown> = {}
  const environments: Record<string, unknown> = {}
  for (const suffix of ['default', 'training-120', 'random-battle']) {
    const recipe = JSON.parse(await readFile(resolve('packs/environment-' + suffix, 'package.json'), 'utf8'))
    recipe.version = version
    recipe.dependencies = { [name]: version, ...recipe.arcadiaShippedDependencies }
    recipe.dist = { integrity: 'sha512-' + createHash('sha512').update(JSON.stringify(recipe)).digest('base64') }
    environments[recipe.arcadiaEnvironment.id] = {
      version,
      integrity: recipe.dist.integrity,
      digest: createHash('sha256').update(recipeIdentity(recipe)).digest('hex'),
    }
    recipes['https://registry.npmjs.org/' + encodeURIComponent(recipe.name) + '/' + version] = recipe
  }
  const effectsFile = join(source, manifest.arcadia.effectArtifact)
  const artifact = JSON.parse(await readFile(effectsFile, 'utf8'))
  artifact.source += '\n// independent official release\n'
  await writeFile(effectsFile, JSON.stringify(artifact))
  const bytes = await withShippedCatalogArchive(source, undefined, file => readFile(file))
  const metadata = {
    name,
    'dist-tags': { latest: version },
    versions: {
      [version]: {
        version,
        engines: manifest.engines,
        dist: { tarball: url, integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') },
      },
    },
  }
  const channel = {
    revision: 1,
    engine: '*',
    base: { version, integrity: metadata.versions[version]!.dist.integrity },
    environments,
  }
  recipes[channelUrl] = { schemaVersion: 1, stable: channel, preview: channel }
  return { name, shipped, version, url, bytes, metadata, recipes }
}

let release: Awaited<ReturnType<typeof buildOfficialRelease>> | undefined

async function officialReleaseFixture() {
  const root = await mkdtemp(join(tmpdir(), 'server-pack-update-'))
  directories.push(root)
  release ??= await buildOfficialRelease(join(root, 'source'))
  return { root, ...release }
}

function requestUrl(input: Parameters<typeof fetch>[0]) {
  return input instanceof Request ? input.url : input.toString()
}

it('requires all selected environment manifests and restarts from the complete cached release offline', async () => {
  const { root, name, shipped, version, url, bytes, metadata, recipes } = await officialReleaseFixture()
  const { serverBase, serverOfficialEnvironments, shippedBaseRoot, updateRunningServerBase } =
    await import('../server-base-pack')
  const data = join(root, 'state')
  const initial = { directory: shippedBaseRoot(), version: shipped }
  const signal = AbortSignal.timeout(60000)
  const trainingUrl = Object.keys(recipes).find(url => url.includes('training-120'))!
  let wrongVersion = true
  const registry = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const request = requestUrl(input)
    if (request === url) return new Response(new Uint8Array(bytes))
    if (wrongVersion && request === trainingUrl)
      return Response.json({ name: '@arcadia-eternity/environment-training-120', version: '1.0.0' })
    return Response.json(recipes[request] ?? metadata)
  })
  const activate = vi.fn(async (directory: string) => {
    await serverOfficialEnvironments(directory)
  })
  try {
    await expect(updateRunningServerBase(data, initial, activate, signal)).rejects.toThrow(
      'OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH',
    )
    expect(activate).not.toHaveBeenCalled()
    const fallback = await serverBase(data)
    expect(fallback).toMatchObject(initial)
    wrongVersion = false
    await updateRunningServerBase(data, fallback, activate, signal)
    registry.mockImplementation(async () => {
      throw new Error('registry offline')
    })
    const selection = await serverBase(data)
    expect(selection.version).toBe(version)
    const { environments } = await serverOfficialEnvironments(selection.directory)
    expect(environments.map(doc => doc.packages[name])).toEqual([version, version, version])
    const training = JSON.parse(await readFile(resolve('packs/environment-training-120/package.json'), 'utf8'))
    expect(environments.find(doc => doc.id === 'training-120')).toMatchObject({
      name: training.arcadiaEnvironment.name,
      packages: { [name]: version, ...training.arcadiaShippedDependencies },
    })
  } finally {
    registry.mockRestore()
  }
}, 60000)

it('caches a base dependency without fetching environments or changing server startup', async () => {
  const { root, shipped, version, url, bytes, metadata } = await officialReleaseFixture()
  const { serverBaseInRange, serverBase } = await import('../server-base-pack')
  const data = join(root, 'state')
  const registry = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async input =>
      requestUrl(input) === url ? new Response(new Uint8Array(bytes)) : Response.json(metadata),
    )
  try {
    expect(await serverBaseInRange(data, version)).toBeUndefined()
    expect(registry).not.toHaveBeenCalled()
    const directory = await serverBaseInRange(data, version, { signal: AbortSignal.timeout(60000) })
    expect(directory).toBeDefined()
    expect(registry).toHaveBeenCalledTimes(2)
    registry.mockClear().mockRejectedValue(new Error('registry offline'))
    expect(await serverBaseInRange(data, version)).toBe(directory)
    expect((await serverBase(data)).version).toBe(shipped)
    expect(registry).not.toHaveBeenCalled()
  } finally {
    registry.mockRestore()
  }
}, 60000)

it('restores the previous official base when live activation fails and keeps the failed version out of startup selection', async () => {
  const { root, shipped, version, url, bytes, metadata, recipes } = await officialReleaseFixture()
  const { serverBase, shippedBaseRoot, updateRunningServerBase } = await import('../server-base-pack')
  const data = join(root, 'state')
  const registry = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const request = requestUrl(input)
    return request === url ? new Response(new Uint8Array(bytes)) : Response.json(recipes[request] ?? metadata)
  })
  const activated: string[] = []
  try {
    await expect(
      updateRunningServerBase(
        data,
        { directory: shippedBaseRoot(), version: shipped },
        async directory => {
          const pkg = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
          activated.push(pkg.version)
          if (pkg.version === version) throw new Error('second binding unavailable')
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow('second binding unavailable')
    expect(activated).toEqual([version, shipped])
    expect((await serverBase(data)).version).toBe(shipped)
  } finally {
    registry.mockRestore()
  }
}, 60000)

it('keeps official base package checks and updates manual', async () => {
  const { root, name, shipped, version, url, bytes, metadata, recipes } = await officialReleaseFixture()
  const data = join(root, 'state')
  const archive = join(root, 'package.tgz')
  await writeFile(archive, bytes)
  const preload = join(root, 'registry.mjs')
  await writeFile(
    preload,
    `
    import { readFile } from 'node:fs/promises'
    globalThis.fetch = async url => {
      const recipes = ${JSON.stringify(recipes)}
      if (Object.hasOwn(recipes, String(url))) return Response.json(recipes[String(url)])
      if (String(url) === ${JSON.stringify(url)}) return new Response(await readFile(${JSON.stringify(archive)}))
      if (String(url) === ${JSON.stringify('https://registry.npmjs.org/' + encodeURIComponent(name))}) return Response.json(${JSON.stringify(metadata)})
      throw new Error('Unexpected request: ' + url)
    }
  `,
  )
  const update = (action: string) => command(['base-pack', action, '--data-dir', data], preload)
  expect(await update('check')).toMatchObject({
    installedVersion: shipped,
    availableVersion: version,
  })
  await writeFile(archive, 'incomplete')
  await expect(update('update')).rejects.toThrow(/SOURCE_INTEGRITY_MISMATCH/)
  await writeFile(archive, bytes)
  expect(await update('update')).toMatchObject({
    installedVersion: version,
    availableVersion: null,
  })
  await expect((await import('../server-base-pack')).serverBase(data)).resolves.toMatchObject({ version })
}, 120_000)
