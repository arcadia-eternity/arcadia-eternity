import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WorkshopGraphPackage } from '@arcadia-eternity/pack-loader/workshop'
import { DesktopWorkshop } from '../workshop.ts'

const now = Date.parse('2026-11-26T00:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()
const commit = (char: string) => char.repeat(40)
const gitResolved = (repo: string, char: string) => `git+ssh://git@github.com/${repo}.git#${commit(char)}`
const npmResolved = (name: string, version: string) =>
  `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`

let root: string
before(async () => {
  root = await mkdtemp(join(tmpdir(), 'arcadia-workshop-'))
})
after(async () => {
  await rm(root, { recursive: true, force: true })
})

const project = (
  id: string,
  kind: 'package' | 'environment',
  name: string,
  source: { type: 'git'; url: string } | { type: 'npm' } = {
    type: 'git',
    url: 'https://github.com/' + id.replace('.', '/'),
  },
) => ({
  id,
  kind,
  name,
  source,
  title: id,
  summary: '',
  authors: ['demo'],
  tags: [],
  official: false,
  featured: false,
})

type Revocation = { name: string; version: string; reason: string; revokedAt: string }
function registry(
  revocations: Revocation[] = [],
  {
    id = 'official',
    site = 'https://registry.test/',
    projects,
  }: { id?: string; site?: string; projects?: unknown[] } = {},
) {
  const files = new Map<string, Uint8Array>()
  files.set(
    site + 'index.json',
    new TextEncoder().encode(
      JSON.stringify({
        type: 'index',
        spec: 2,
        registry: id,
        generatedAt: iso(now),
        projects: projects ?? [
          project('demo.pets', 'package', '@demo/pets'),
          project('demo.base', 'package', '@demo/base', { type: 'npm' }),
          project('demo.env', 'environment', '@demo/env'),
        ],
        revocations,
      }),
    ),
  )
  let online = true
  const fetch = async (url: string) => {
    if (!online) throw new Error('offline')
    return files.get(url) ?? null
  }
  return { officialSites: [site], fetch, files, setOnline: (value: boolean) => void (online = value) }
}

type Graph = WorkshopGraphPackage[]
function host(options: { graph?: Graph; lock?: unknown; installed?: Graph[]; prepared?: Graph } = {}) {
  const calls: string[] = []
  return {
    calls,
    host: {
      listPackages: async () => (options.installed ?? []).map((graph, i) => ({ id: 'p' + i, ...graph[0], graph })),
      installPackage: async (spec: string, verify: (graph: Graph) => void) => {
        calls.push(spec)
        verify(options.graph ?? [])
        return 'installed-id'
      },
      installEnvironment: async (
        spec: string,
        environmentId: string | undefined,
        verify: (recipe: { directory: string }) => Promise<void>,
        verifyGraph: (graph: Graph) => void,
      ) => {
        calls.push(spec + ' ' + (environmentId ?? ''))
        const directory = await mkdtemp(join(root, 'recipe-'))
        if (options.lock) await writeFile(join(directory, 'package-lock.json'), JSON.stringify(options.lock))
        await verify({ directory })
        verifyGraph(options.prepared ?? [])
        return { operationId: 'op' }
      },
    },
  }
}
const versions = async () => [{ version: '1.0.0', commit: commit('a') }]

test('checks the current host PATH for Git without reading a registry', async t => {
  const workshop = new DesktopWorkshop({ directory: root, host: host().host })
  const originalPath = process.env.PATH
  t.after(() => {
    if (originalPath === undefined) delete process.env.PATH
    else process.env.PATH = originalPath
  })
  process.env.PATH = await mkdtemp(join(root, 'empty-path-'))
  assert.deepEqual(await workshop.request({ action: 'git-status' }), { gitAvailable: false })
  if (process.platform !== 'win32') {
    await writeFile(join(process.env.PATH, 'git'), '#!/bin/sh\necho "git version 2.45.0"\n', { mode: 0o755 })
    assert.deepEqual(await workshop.request({ action: 'git-status' }), { gitAvailable: true })
  }
})

test('installs a package from its declared Git source only when the resolved graph comes from listed sources', async () => {
  const r = registry()
  const good = host({
    graph: [
      { name: '@demo/pets', version: '1.0.0', resolved: gitResolved('demo/pets', 'a') },
      { name: '@demo/base', version: '2.0.0', resolved: npmResolved('@demo/base', '2.0.0') },
      { name: 'left-pad', version: '1.3.0', resolved: npmResolved('left-pad', '1.3.0') },
    ],
  })
  const workshop = new DesktopWorkshop({ directory: join(root, 'a'), host: good.host, ...r, versions, now: () => now })
  assert.deepEqual(await workshop.request({ action: 'install', name: '@demo/pets', version: '1.0.0' }), {
    packageId: 'installed-id',
  })
  assert.deepEqual(good.calls, ['@demo/pets@git+https://github.com/demo/pets.git#semver:1.0.0'])

  for (const graph of [
    [{ name: '@demo/pets', version: '1.0.0', resolved: gitResolved('fork/pets', 'a') }],
    [{ name: '@demo/pets', version: '1.0.0', resolved: npmResolved('@demo/pets', '1.0.0') }],
    [
      { name: '@demo/pets', version: '1.0.0', resolved: gitResolved('demo/pets', 'a') },
      { name: '@demo/base', version: '2.0.0', resolved: gitResolved('evil/base', 'b') },
    ],
    [{ name: '@demo/pets', version: '1.0.1', resolved: gitResolved('demo/pets', 'a') }],
  ]) {
    const other = new DesktopWorkshop({ directory: join(root, 'b'), host: host({ graph }).host, ...r, now: () => now })
    await assert.rejects(
      other.request({ action: 'install', name: '@demo/pets', version: '1.0.0' }),
      /WORKSHOP_SOURCE_MISMATCH/,
    )
  }
  const other = new DesktopWorkshop({ directory: join(root, 'b'), host: good.host, ...r, now: () => now })
  await assert.rejects(
    other.request({ action: 'install', name: '@demo/pets', version: '^1.0.0' }),
    /WORKSHOP_VERSION_INVALID/,
  )
  await assert.rejects(
    other.request({ action: 'install', name: '@demo/pets', version: '1.0.0', environmentId: 'x' }),
    /WORKSHOP_REQUEST_INVALID/,
  )
  await assert.rejects(
    other.request({ action: 'install', npm: '@demo/pets', version: '1.0.0' } as never),
    /WORKSHOP_REQUEST_INVALID/,
  )
})

test('lists live versions without revoked ones', async () => {
  const r = registry([{ name: '@demo/pets', version: '1.1.0', reason: 'broken', revokedAt: iso(now) }])
  const listed: string[] = []
  const workshop = new DesktopWorkshop({
    directory: join(root, 'versions'),
    host: host().host,
    ...r,
    now: () => now,
    versions: async item => {
      listed.push(item.name)
      return [
        { version: '1.1.0', commit: commit('b') },
        { version: '1.0.0', commit: commit('a') },
      ]
    },
  })
  assert.deepEqual(await workshop.request({ action: 'versions', name: '@demo/pets' }), {
    versions: [{ version: '1.0.0', commit: commit('a') }],
  })
  assert.deepEqual(listed, ['@demo/pets'])
  await assert.rejects(workshop.request({ action: 'versions', name: '@demo/other' }), /WORKSHOP_PROJECT_UNKNOWN/)
})

test('rejects an expected version source replaced by a refreshed index before listing releases', async () => {
  const oldSource = 'https://github.com/demo/pets'
  const newSource = 'https://github.com/demo/new-pets'
  const r = registry()
  const calls: string[] = []
  const workshop = new DesktopWorkshop({
    directory: join(root, 'version-sources'),
    host: host().host,
    ...r,
    versions: async item => {
      if (item.source.type === 'git') calls.push(item.source.url)
      return versions()
    },
  })
  const lookup = { action: 'versions' as const, name: '@demo/pets' }
  const expected = { versions: await versions() }
  await workshop.request({ action: 'view' })
  assert.deepEqual(await workshop.request({ ...lookup, expectedSource: oldSource }), expected)

  const changed = registry([], {
    projects: [project('demo.pets', 'package', '@demo/pets', { type: 'git', url: newSource })],
  })
  const indexUrl = r.officialSites[0] + 'index.json'
  r.files.set(indexUrl, changed.files.get(indexUrl)!)
  await workshop.request({ action: 'refresh' })
  await assert.rejects(workshop.request({ ...lookup, expectedSource: oldSource }), /WORKSHOP_VERSION_SOURCE_CHANGED/)
  assert.deepEqual(calls, [oldSource])
  assert.deepEqual(await workshop.request({ ...lookup, expectedSource: newSource }), expected)
  assert.deepEqual(await workshop.request(lookup), expected)
  assert.deepEqual(calls, [oldSource, newSource, newSource])
})

test('checks the sources an environment locks and resolves at apply time', async () => {
  const r = registry()
  const lock = {
    packages: {
      '': { name: '@demo/env' },
      'node_modules/@demo/base': { version: '2.0.0', resolved: npmResolved('@demo/base', '2.0.0') },
      'node_modules/left-pad': { version: '1.3.0', resolved: npmResolved('left-pad', '1.3.0') },
    },
  }
  const ok = host({ lock })
  const workshop = new DesktopWorkshop({
    directory: join(root, 'c'),
    host: ok.host,
    ...r,
    versions,
    now: () => now,
  })
  assert.deepEqual(
    await workshop.request({ action: 'install', name: '@demo/env', version: '1.0.0', environmentId: 'friends' }),
    { operationId: 'op' },
  )
  assert.deepEqual(ok.calls, ['@demo/env@git+https://github.com/demo/env.git#semver:1.0.0 friends'])
  for (const bad of [
    host({
      lock: { packages: { 'node_modules/@demo/base': { version: '2.0.0', resolved: gitResolved('evil/base', 'c') } } },
    }),
    host({ prepared: [{ name: '@demo/pets', version: '1.0.0', resolved: npmResolved('@demo/pets', '1.0.0') }] }),
  ]) {
    const client = new DesktopWorkshop({
      directory: join(root, 'd'),
      host: bad.host,
      ...r,
      versions,
      now: () => now,
    })
    await assert.rejects(
      client.request({ action: 'install', name: '@demo/env', version: '1.0.0' }),
      /WORKSHOP_SOURCE_MISMATCH/,
    )
  }
})

test('refuses installs from a stale offline index and reports revoked installed packages', async () => {
  const r = registry([{ name: '@demo/base', version: '2.0.0', reason: 'malicious', revokedAt: iso(now) }])
  const h = host({
    installed: [
      [
        { name: '@demo/pets', version: '1.0.0' },
        { name: '@demo/base', version: '2.0.0' },
      ],
    ],
  })
  const directory = join(root, 'e')
  const workshop = new DesktopWorkshop({ directory, host: h.host, ...r, now: () => now })
  const fresh = await workshop.request({ action: 'refresh' })
  assert.ok('freshness' in fresh)
  assert.equal(fresh.freshness, 'fresh')
  assert.deepEqual(fresh.revokedInstalled, [
    { packageId: 'p0', name: '@demo/base', version: '2.0.0', reason: 'malicious' },
  ])
  assert.deepEqual(await readdir(join(directory, 'index')), ['official.json'])

  r.setOnline(false)
  const restarted = new DesktopWorkshop({ directory, host: h.host, ...r, now: () => now })
  const view = await restarted.request({ action: 'refresh' })
  assert.ok('freshness' in view)
  assert.equal(view.freshness, 'stale')
  assert.equal(view.projects.length, 3)
  await assert.rejects(
    restarted.request({ action: 'install', name: '@demo/pets', version: '1.0.0' }),
    /WORKSHOP_INDEX_STALE/,
  )
  assert.deepEqual(h.calls, [])
})

test('adds a third-party index by its registry ID and applies official revocations to it', async () => {
  const official = registry([{ name: '@demo/base', version: '2.0.0', reason: 'malicious', revokedAt: iso(now) }])
  const site = 'https://community.test/'
  const community = registry([], {
    id: 'community',
    site,
    projects: [{ ...project('demo.pets', 'package', '@demo/pets'), official: true }],
  })
  const fetch = async (url: string) => official.files.get(url) ?? community.files.get(url) ?? null
  const h = host({
    graph: [
      { name: '@demo/pets', version: '1.0.0', resolved: gitResolved('demo/pets', 'a') },
      { name: '@demo/base', version: '2.0.0', resolved: npmResolved('@demo/base', '2.0.0') },
    ],
  })
  const directory = join(root, 'g')
  const options = { directory, host: h.host, officialSites: official.officialSites, fetch, now: () => now }
  const workshop = new DesktopWorkshop(options)

  await assert.rejects(workshop.request({ action: 'view', registry: 'community' }), /WORKSHOP_REGISTRY_UNKNOWN/)
  const preview = await workshop.request({ action: 'preview-registry', site: site.slice(0, -1) })
  assert.deepEqual(preview, { id: 'community', site, projects: 1, generatedAt: iso(now) })
  await assert.rejects(workshop.request({ action: 'add-registry', site, id: 'other' }), /WORKSHOP_REGISTRY_MISMATCH/)
  await assert.rejects(
    workshop.request({ action: 'add-registry', site: 'http://community.test/', id: 'community' }),
    /WORKSHOP_URL_INVALID/,
  )
  assert.deepEqual(await workshop.request({ action: 'add-registry', site, id: 'community' }), { id: 'community' })
  await assert.rejects(workshop.request({ action: 'add-registry', site, id: 'community' }), /WORKSHOP_REGISTRY_EXISTS/)

  const restarted = new DesktopWorkshop(options)
  const list = await restarted.request({ action: 'registries' })
  assert.ok('registries' in list)
  assert.deepEqual(
    list.registries.map(item => [item.id, item.official]),
    [
      ['official', true],
      ['community', false],
    ],
  )
  const view = await restarted.request({ action: 'refresh', registry: 'community' })
  assert.ok('projects' in view)
  assert.equal(view.official, false)
  assert.equal(view.projects[0].official, false)

  await assert.rejects(
    restarted.request({ action: 'install', registry: 'community', name: '@demo/pets', version: '1.0.0' }),
    /WORKSHOP_RELEASE_REVOKED/,
  )
  assert.deepEqual(await restarted.request({ action: 'remove-registry', registry: 'community' }), { id: 'community' })
  assert.deepEqual(await readdir(join(directory, 'index')), ['official.json'])
  await assert.rejects(
    restarted.request({ action: 'remove-registry', registry: 'official' }),
    /WORKSHOP_REQUEST_INVALID/,
  )
})

test('rejects revoked versions in any staged project, using the cache when offline', async () => {
  const r = registry([{ name: '@demo/base', version: '2.0.0', reason: 'malicious', revokedAt: iso(now) }])
  const staged = join(root, 'staged')
  const lockWith = (version: string) =>
    writeFile(
      join(staged, 'package-lock.json'),
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          '': {},
          'node_modules/@demo/pets': { version: '1.0.0' },
          'node_modules/@demo/pets/node_modules/@demo/base': { version },
        },
      }),
    )
  await mkdir(staged, { recursive: true })
  const directory = join(root, 'check')
  const fresh = new DesktopWorkshop({ directory, host: host().host, ...r, now: () => now })
  // Without a cached index and no network, there is nothing to check against.
  r.setOnline(false)
  await lockWith('2.0.0')
  await fresh.checkProject(staged)
  r.setOnline(true)
  await assert.rejects(fresh.checkProject(staged), /WORKSHOP_RELEASE_REVOKED/)
  await lockWith('2.0.1')
  await fresh.checkProject(staged)

  r.setOnline(false)
  const restarted = new DesktopWorkshop({ directory, host: host().host, ...r, now: () => now })
  await lockWith('2.0.0')
  await assert.rejects(restarted.checkProject(staged), /WORKSHOP_RELEASE_REVOKED/)
  const missing = join(root, 'no-lock')
  await mkdir(missing, { recursive: true })
  await restarted.checkProject(missing)
  const verifySkin = restarted.skinVerifier(new AbortController().signal)
  await assert.rejects(verifySkin('@demo/base', '2.0.0'), /WORKSHOP_RELEASE_REVOKED/)
  await verifySkin('unlisted-style', '1.0.0')
})

test('sends the shipped base through the package installer', async () => {
  const base = '@arcadia-eternity/data-pack-base'
  const r = registry([], { projects: [project('official.base', 'package', base, { type: 'npm' })] })
  const shipped = host({ installed: [[{ name: base, version: '5.1.0' }]] })
  const workshop = new DesktopWorkshop({
    directory: join(root, 'shipped'),
    host: {
      ...shipped.host,
      async installBaseInEnvironment(destination, version, verify) {
        assert.equal(destination.id, 'practice')
        assert.throws(() => verify([{ name: base, version: '4.0.0' }]), /WORKSHOP_SOURCE_MISMATCH/)
        verify([{ name: base, version }])
        return { operationId: 'scoped' }
      },
      installPackage: async spec => {
        shipped.calls.push(spec)
        return 'p0'
      },
    },
    ...r,
    now: () => now,
  })
  assert.deepEqual(await workshop.request({ action: 'install', name: base, version: '5.1.0' }), { packageId: 'p0' })
  assert.deepEqual(
    await workshop.request({
      action: 'install',
      name: base,
      version: '5.1.0',
      baseDestination: { id: 'practice', name: '练习', revision: 'a' },
    }),
    { operationId: 'scoped' },
  )
  assert.deepEqual(shipped.calls, [base + '@5.1.0'])
})

test('environment dependency updates recheck source and revocations before acquiring selected releases', async () => {
  const base = '@arcadia-eternity/data-pack-base'
  const r = registry([{ name: base, version: '2.0.0', reason: 'withdrawn', revokedAt: iso(now) }], {
    projects: [
      project('official.base', 'package', base, { type: 'npm' }),
      project('demo.pets', 'package', '@demo/pets'),
    ],
  })
  const calls: string[] = []
  const workshop = new DesktopWorkshop({
    directory: join(root, 'updates'),
    ...r,
    host: {
      ...host().host,
      async installPackage(spec) {
        calls.push(spec)
        return 'bundled'
      },
    },
  })
  await assert.rejects(
    workshop.request({ action: 'install', name: '@demo/pets', version: '1.0.0', expectedSource: 'npm' }),
    /WORKSHOP_VERSION_SOURCE_CHANGED/,
  )
  await assert.rejects(
    workshop.request({ action: 'install', name: base, version: '2.0.0' }),
    /WORKSHOP_RELEASE_REVOKED/,
  )
  assert.deepEqual(await workshop.request({ action: 'install', name: base, version: '2.1.0' }), {
    packageId: 'bundled',
  })
  r.setOnline(false)
  await assert.rejects(workshop.request({ action: 'install', name: base, version: '2.2.0' }), /WORKSHOP_INDEX_STALE/)
  assert.deepEqual(calls, [base + '@2.1.0'])
})
