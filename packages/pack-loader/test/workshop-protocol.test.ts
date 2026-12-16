import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WorkshopClient,
  availableVersions,
  dependencyUpdateRange,
  eligibleUpdate,
  pinDependencyUpdates,
  planDependencyUpdates,
  isDependencySpec,
  jsdelivrGitVersionLister,
  matchesWorkshopSource,
  parseDependencySpec,
  parseExactPackageSpec,
  parseIndex,
  parseLockedGit,
  resolveWorkshopTarget,
  satisfiesSpec,
  verifyWorkshopGraph,
  workshopDependencySpec,
  workshopPackageSpec,
  type WorkshopCache,
  type WorkshopCacheStore,
  type WorkshopIndex,
} from '../workshop'
import { fileWorkshopCacheStore, parseTagVersions } from '../node'

const commit = 'a'.repeat(40)
it('changes only selected workshop sources and pins the chosen release without replacing its range', () => {
  const previous = 'git+https://github.com/old/forest.git#semver:^1.0.0'
  const declarations = { forest: previous, ocean: '~2', hills: previous, kept: previous, fixed: '1.0.0' }
  const selection = {
    versions: { forest: '1.2.0', ocean: '2.2.1', hills: '1.1.0' },
    sourceChanges: {
      forest: 'npm',
      ocean: 'https://git.example.org/team/ocean',
      hills: 'https://github.com/new/hills',
    },
  }
  const { packages, pins } = planDependencyUpdates(declarations, selection)
  expect(packages).toEqual({
    forest: '^1.0.0',
    ocean: 'git+https://git.example.org/team/ocean.git#semver:~2',
    hills: 'git+https://github.com/new/hills.git#semver:^1.0.0',
    kept: previous,
    fixed: '1.0.0',
  })
  expect(pins).toEqual({
    forest: '1.2.0',
    ocean: 'git+https://git.example.org/team/ocean.git#semver:2.2.1',
    hills: 'git+https://github.com/new/hills.git#semver:1.1.0',
    kept: previous,
    fixed: '1.0.0',
  })
  expect(declarations.forest).toBe(previous)
  for (const [name, source, version] of [
    ['forest', 'npm', '2.0.0'],
    ['forest', 'https://github.com/old/forest', '1.2.0'],
    ['forest', 'file:/tmp/other', '1.2.0'],
    ['fixed', 'https://github.com/new/fixed', '1.0.0'],
  ])
    expect(() =>
      planDependencyUpdates(declarations, { versions: { [name]: version }, sourceChanges: { [name]: source } }),
    ).toThrow()
  expect(() => planDependencyUpdates(declarations, { ...selection, sourceChanges: { kept: 'npm' } })).toThrow()
  const versions = [{ version: '1.1.0', updateEligible: false as const }, { version: '1.0.0' }, { version: '0.9.0' }]
  expect(eligibleUpdate(versions, '1.0.0', '*', undefined, true)).toBe('1.0.0')
  expect(eligibleUpdate(versions, '1.0.0', '*', version => version === '1.0.0', true)).toBeUndefined()
  expect(eligibleUpdate(versions, '1.0.0', '*')).toBeUndefined()
})

it('selects eligible updates within npm and Git ranges, preserving pins and sources', () => {
  const versions = ['2.0.0', '1.9.0-beta.1', '1.8.0', '1.5.0', '1.4.0'].map(version => ({ version }))
  expect(eligibleUpdate(versions, '1.3.0', '^1.3', version => version === '1.8.0')).toBe('1.5.0')
  expect(eligibleUpdate([{ version: '1.2.0', updateEligible: false }], '1.1.0')).toBeUndefined()
  expect(eligibleUpdate(versions, '1.5.0', '~1.5')).toBeUndefined()
  const git = 'github:demo/pets#semver:'
  const packages = { pets: git + '^1', pinned: '1.0.0', local: 'file:candidates/old.tgz' }
  expect(pinDependencyUpdates(packages, { pets: '1.5.0' })).toEqual({ ...packages, pets: git + '1.5.0' })
  expect(packages.pets).toBe(git + '^1')
  for (const spec of [
    '1.0.0',
    '= 1.0.0',
    git + '1.2.3',
    `github:demo/pets#${commit}`,
    packages.local,
    'https://example.com/p.tgz',
  ])
    expect(dependencyUpdateRange(spec)).toBeUndefined()
  for (const [name, version] of [
    ['pets', '2.0.0'],
    ['pinned', '1.0.1'],
    ['local', '1.1.0'],
    ['missing', '1.1.0'],
  ])
    expect(() => pinDependencyUpdates(packages, { [name]: version })).toThrow()
})
const index = (revocations: WorkshopIndex['revocations'] = []): WorkshopIndex => ({
  type: 'index',
  spec: 2,
  registry: 'test',
  generatedAt: '2026-11-29T00:00:00.000Z',
  projects: [
    {
      id: 'demo.pets',
      kind: 'package',
      name: '@demo/pets',
      source: { type: 'git', url: 'https://github.com/demo/pets' },
      title: 'Pets',
      summary: '',
      authors: ['demo'],
      tags: [],
      official: false,
      featured: false,
    },
    {
      id: 'demo.moves',
      kind: 'package',
      name: '@demo/moves',
      source: { type: 'npm' },
      title: 'Moves',
      summary: '',
      authors: ['demo'],
      tags: [],
      official: false,
      featured: false,
    },
  ],
  revocations,
})
const memory = (): WorkshopCacheStore & { values: Map<string, WorkshopCache> } => {
  const values = new Map<string, WorkshopCache>()
  return { values, read: async id => values.get(id), write: async (id, value) => void values.set(id, value) }
}
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))

describe('dependency declarations', () => {
  it('accepts npm ranges, Git URLs locked by semver or commit, and HTTPS tarballs', () => {
    expect(parseDependencySpec('^1.2.0')).toEqual({ type: 'range', range: '^1.2.0' })
    expect(parseDependencySpec('git+https://github.com/demo/pets.git#semver:^1.0.0')).toEqual({
      type: 'git',
      repository: 'https://github.com/demo/pets',
      range: '^1.0.0',
    })
    expect(parseDependencySpec('github:demo/pets#' + commit)).toEqual({
      type: 'git',
      repository: 'https://github.com/demo/pets',
      commit,
    })
    expect(parseDependencySpec('https://github.com/demo/pets/releases/download/v1.0.0/pets-1.0.0.tgz')?.type).toBe(
      'tarball',
    )
    expect(parseDependencySpec('>=1.5 <2')).toEqual({ type: 'range', range: '>=1.5 <2' })
  })

  it('rejects branches, local paths, credentials and non-HTTPS transports', () => {
    for (const spec of [
      'git+https://github.com/demo/pets.git',
      'git+https://github.com/demo/pets.git#main',
      'github:demo/pets',
      'git+ssh://git@github.com/demo/pets.git#semver:^1.0.0',
      'git+https://user:token@github.com/demo/pets.git#semver:^1.0.0',
      'file:../pets',
      'link:../pets',
      'workspace:*',
      'http://example.com/pets.tgz',
      'https://example.com/pets.tgz#x',
    ])
      expect(isDependencySpec(spec), spec).toBe(false)
  })

  it('matches installed versions to the declaration npm resolved', () => {
    const resolved = 'git+ssh://git@github.com/demo/pets.git#' + commit
    expect(parseLockedGit(resolved)).toEqual({ repository: 'https://github.com/demo/pets', commit })
    expect(satisfiesSpec('1.2.0', 'git+https://github.com/demo/pets.git#semver:^1.0.0', resolved)).toBe(true)
    expect(satisfiesSpec('2.0.0', 'git+https://github.com/demo/pets.git#semver:^1.0.0', resolved)).toBe(false)
    expect(satisfiesSpec('1.2.0', 'git+https://github.com/other/pets.git#semver:^1.0.0', resolved)).toBe(false)
    expect(satisfiesSpec('1.2.0', 'git+https://github.com/demo/pets.git#semver:^1.0.0', undefined)).toBe(false)
    const tarball = 'https://github.com/demo/pets/releases/download/v1.0.0/pets-1.0.0.tgz'
    expect(satisfiesSpec('1.0.0', tarball, tarball)).toBe(true)
    expect(satisfiesSpec('1.0.0', tarball, 'https://example.org/pets-1.0.0.tgz')).toBe(false)
  })

  it('writes the npm declaration of an exact version and recognizes lock entries from the declared source', () => {
    const [git, npm] = index().projects
    expect(workshopDependencySpec(git, '1.0.0')).toBe('git+https://github.com/demo/pets.git#semver:1.0.0')
    expect(workshopDependencySpec(npm, '1.0.0')).toBe('1.0.0')
    expect(matchesWorkshopSource(git, 'git+ssh://git@github.com/demo/pets.git#' + commit)).toBe(true)
    expect(matchesWorkshopSource(git, 'git+ssh://git@github.com/fork/pets.git#' + commit)).toBe(false)
    expect(matchesWorkshopSource(git, 'https://registry.npmjs.org/@demo/pets/-/pets-1.0.0.tgz')).toBe(false)
    expect(matchesWorkshopSource(npm, 'https://registry.npmjs.org/@demo/moves/-/moves-1.0.0.tgz')).toBe(true)
    expect(matchesWorkshopSource(npm, 'git+ssh://git@github.com/demo/moves.git#' + commit)).toBe(false)
  })

  it('reads exact package specs from the registry or a Git release tag', () => {
    const [git, npm] = index().projects
    const spec = workshopPackageSpec(git, '1.0.0')
    expect(spec).toBe('@demo/pets@git+https://github.com/demo/pets.git#semver:1.0.0')
    expect(parseExactPackageSpec(spec)).toEqual({
      name: '@demo/pets',
      version: '1.0.0',
      source: 'git+https://github.com/demo/pets.git#semver:1.0.0',
    })
    expect(parseExactPackageSpec(workshopPackageSpec(npm, '2.0.0'))).toEqual({ name: npm.name, version: '2.0.0' })
    for (const value of [
      '@demo/pets@^1.0.0',
      '@demo/pets@git+https://github.com/demo/pets.git#semver:^1.0.0',
      '@demo/pets@git+https://github.com/demo/pets.git#' + commit,
      '@demo/pets',
      'Demo@1.0.0',
    ])
      expect(parseExactPackageSpec(value), value).toBeUndefined()
  })
})

describe('workshop index', () => {
  it('rejects unknown fields, duplicate names and non-HTTPS Git sources', () => {
    expect(() => parseIndex({ ...index(), extra: 1 })).toThrow('WORKSHOP_METADATA_INVALID')
    const [first] = index().projects
    expect(() => parseIndex({ ...index(), projects: [first, { ...first, id: 'demo.other' }] })).toThrow(
      'WORKSHOP_METADATA_INVALID',
    )
    expect(() =>
      parseIndex({ ...index(), projects: [{ ...first, source: { type: 'git', url: 'http://github.com/demo/pets' } }] }),
    ).toThrow('WORKSHOP_METADATA_INVALID')
  })

  it('reads the first reachable site, caches it and serves the cache as stale offline', async () => {
    const store = memory()
    let online = true
    const fetch = async (url: string) => {
      if (!online) throw new Error('offline')
      return url.startsWith('https://primary.test/') ? null : bytes(index())
    }
    const client = new WorkshopClient({
      sites: ['https://primary.test/', 'https://mirror.test'],
      registry: 'test',
      store,
      fetch,
    })
    expect((await client.refresh()).freshness).toBe('fresh')
    expect(store.values.get('test')?.site).toBe('https://mirror.test/')
    online = false
    const offline = await client.refresh()
    expect(offline.freshness).toBe('stale')
    expect(offline.error?.code).toBe('WORKSHOP_SITES_FAILED')
  })

  it('rejects an index for another registry', async () => {
    const client = new WorkshopClient({
      sites: ['https://mirror.test/'],
      registry: 'other',
      store: memory(),
      fetch: async () => bytes(index()),
    })
    await expect(client.refresh()).rejects.toThrow('WORKSHOP_SITES_FAILED')
  })

  it('persists the cache on disk', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'workshop-cache-'))
    try {
      const store = fileWorkshopCacheStore(directory)
      await store.write('test', { index: index(), site: 'https://x.test/', checkedAt: '2026-11-29T00:00:00.000Z' })
      expect((await store.read('test'))?.index.projects).toHaveLength(2)
      expect(await store.read('missing')).toBeUndefined()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

describe('installs', () => {
  const view = (revocations: WorkshopIndex['revocations'] = []) => ({
    registry: 'test',
    index: index(revocations),
    freshness: 'fresh' as const,
  })
  const revoked = { name: '@demo/pets', version: '1.0.0', reason: 'broken', revokedAt: '2026-11-29T00:00:00.000Z' }

  it('refuses stale views, unlisted projects and revoked versions', () => {
    expect(() => resolveWorkshopTarget({ ...view(), freshness: 'stale' }, '@demo/pets', '1.0.0')).toThrow(
      'WORKSHOP_INDEX_STALE',
    )
    expect(() => resolveWorkshopTarget(view(), '@demo/other', '1.0.0')).toThrow('WORKSHOP_PROJECT_UNKNOWN')
    expect(() => resolveWorkshopTarget(view([revoked]), '@demo/pets', '1.0.0')).toThrow('WORKSHOP_RELEASE_REVOKED')
    expect(resolveWorkshopTarget(view(), '@demo/pets', '1.0.0').project.id).toBe('demo.pets')
  })

  it('requires the root and listed dependencies to come from their declared sources', () => {
    const target = resolveWorkshopTarget(view(), '@demo/pets', '1.0.0')
    const pets = { name: '@demo/pets', version: '1.0.0', resolved: 'git+ssh://git@github.com/demo/pets.git#' + commit }
    const moves = {
      name: '@demo/moves',
      version: '2.0.0',
      resolved: 'https://registry.npmjs.org/@demo/moves/-/moves-2.0.0.tgz',
    }
    const other = { name: 'left-pad', version: '1.0.0', resolved: 'https://registry.npmjs.org/left-pad/-/l.tgz' }
    expect(() => verifyWorkshopGraph(view(), target, [pets, moves, other])).not.toThrow()
    expect(() => verifyWorkshopGraph(view(), target, [{ ...pets, version: '1.0.1' }])).toThrow(
      'WORKSHOP_SOURCE_MISMATCH',
    )
    expect(() =>
      verifyWorkshopGraph(view(), target, [pets, { ...moves, resolved: 'git+ssh://git@x.test/a/b.git#' + commit }]),
    ).toThrow('WORKSHOP_SOURCE_MISMATCH')
    expect(() =>
      verifyWorkshopGraph(view([{ ...revoked, name: '@demo/moves', version: '2.0.0' }]), target, [pets, moves]),
    ).toThrow('WORKSHOP_RELEASE_REVOKED')
  })

  it('requires an indexed npm package tarball to match the registry, name and version', () => {
    const target = resolveWorkshopTarget(view(), '@demo/moves', '1.0.0')
    const verify = (resolved: string, npmRegistry?: string) =>
      verifyWorkshopGraph(view(), target, [{ name: target.project.name, version: target.version, resolved }], {
        npmRegistry,
      })
    expect(() => verify('https://registry.npmjs.org/@demo/moves/-/moves-1.0.0.tgz')).not.toThrow()
    expect(() => verify('https://registry.npmjs.org/@demo%2fmoves/-/moves-1.0.0.tgz')).not.toThrow()
    expect(() => verify('https://registry.npmjs.org/@demo%2Fmoves/-/moves-1.0.0.tgz')).not.toThrow()
    expect(() =>
      verify('http://127.0.0.1:9876/npm/@demo%2fmoves/-/moves-1.0.0.tgz', 'http://127.0.0.1:9876/npm'),
    ).not.toThrow()
    for (const url of [
      'https://evil.example/@demo/moves/-/moves-1.0.0.tgz',
      'https://registry.npmjs.org/@evil/other/-/other-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/-/moves-2.0.0.tgz',
      'https://registry.npmjs.org/@demo%252fmoves/-/moves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/-/extra/moves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/-/extra/-/moves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves%2f-%2fmoves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo%2fmoves%2f-%2fmoves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/-/foo%2fmoves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/-/../moves-1.0.0.tgz',
      'https://registry.npmjs.org/@demo/moves/%2e%2e/-/moves-1.0.0.tgz',
      'https://registry.npmjs.org/extra/../@demo/moves/-/moves-1.0.0.tgz',
    ])
      expect(() => verify(url)).toThrow('WORKSHOP_SOURCE_MISMATCH')
  })

  it('accepts custom HTTPS registry tarballs with queries under the configured prefix', () => {
    const target = resolveWorkshopTarget(view(), '@demo/moves', '1.0.0')
    const npmRegistry = 'https://mirror.example/npm/'
    const url = `${npmRegistry}download/moves.tgz?revision=2`
    const verify = (resolved: string, registry?: string) =>
      verifyWorkshopGraph(view(), target, [{ name: target.project.name, version: target.version, resolved }], {
        npmRegistry: registry,
      })
    expect(() => verify(url, npmRegistry)).not.toThrow()
    for (const invalid of [
      url + '#fragment',
      url.replace('mirror.example', 'foreign.example'),
      url.replace('/npm/', '/npm-other/'),
      url.replace('/npm/', '/other/%2e%2e/npm/'),
      url.replace('/download/', '/%2fdownload/'),
      url.replace('.tgz', '.zip'),
      url.replace('mirror.example', 'user@mirror.example'),
    ])
      expect(() => verify(invalid, npmRegistry)).toThrow('WORKSHOP_SOURCE_MISMATCH')
    expect(() => verify(url)).toThrow('WORKSHOP_SOURCE_MISMATCH')
    expect(() => verify('https://registry.npmjs.org/@demo/moves/-/moves-1.0.0.tgz?revision=2')).toThrow(
      'WORKSHOP_SOURCE_MISMATCH',
    )
  })
})

describe('versions', () => {
  it('reads v-prefixed tags as npm does and peels annotated tags to their commit', () => {
    const b = 'b'.repeat(40),
      c = 'c'.repeat(40)
    const versions = parseTagVersions(
      [
        `${commit}\trefs/tags/v1.0.0`,
        `${b}\trefs/tags/v1.1.0`,
        `${c}\trefs/tags/v1.1.0^{}`,
        `${commit}\trefs/tags/nightly`,
        `${commit}\trefs/heads/release`,
      ].join('\n'),
    )
    expect(versions).toEqual([
      { version: '1.1.0', commit: c },
      { version: '1.0.0', commit },
    ])
  })

  it('lists GitHub tags through jsDelivr and hides revoked versions', async () => {
    const lister = jsdelivrGitVersionLister(async url => {
      expect(url).toBe('https://data.jsdelivr.com/v1/packages/gh/demo/pets')
      return bytes({ versions: [{ version: '1.0.0' }, { version: '1.1.0' }, { version: 'main' }] })
    })
    const project = index().projects[0]
    const versions = await lister(project, AbortSignal.timeout(1000))
    expect(versions.map(item => item.version)).toEqual(['1.1.0', '1.0.0'])
    const shown = availableVersions(
      index([{ name: '@demo/pets', version: '1.1.0', reason: 'x', revokedAt: '2026-11-29T00:00:00.000Z' }]),
      project,
      versions,
    )
    expect(shown.map(item => item.version)).toEqual(['1.0.0'])
  })
})
