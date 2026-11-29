import { expect, it } from 'vitest'
import { resolveDraftContent, type EditorPackage } from '../environmentRuleCatalog'
import type { ManagedReadyEnvironmentInstallation } from '@arcadia-eternity/protocol'

it.each(['root', 'transitive', 'HTTPS'])('checks the %s pin before reusing a catalog', changed => {
  const repository = 'git+https://example.test/team/pets.git'
  const tarball = 'https://example.test/pets.tgz'
  const declaration = changed === 'HTTPS' ? tarball : `${repository}#semver:1.0.0`
  const member = {
    name: 'pets',
    version: '1.0.0',
    projectId: 'pets',
    namespace: 'pets',
    direct: true,
    dependencies: ['helper'],
    requiredBy: [],
  }
  const capture = (letter: string): ManagedReadyEnvironmentInstallation => ({
    status: 'ready',
    installationId: letter,
    contentRevision: letter,
    draftRevision: letter,
    workspaceId: 'test',
    environmentId: 'test',
    createdAt: 0,
    packages: [],
    document: {
      id: 'test',
      name: 'Test',
      schemaVersion: 2,
      sources: [],
      packages: { pets: declaration },
      rules: { schemaVersion: 1 },
      requires: {},
    },
    members: [
      {
        ...member,
        resolved:
          changed === 'HTTPS'
            ? letter === 'a'
              ? tarball
              : 'https://example.test/other.tgz'
            : `${repository}#${(changed === 'root' ? letter : 'a').repeat(40)}`,
      },
      {
        ...member,
        name: 'helper',
        projectId: 'helper',
        namespace: 'helper',
        direct: false,
        dependencies: [],
        resolved: 'https://example.test/helper.tgz',
        integrity: changed === 'transitive' ? letter : 'a',
      },
    ],
  })
  const selected = capture('a')
  expect(
    resolveDraftContent({
      rows: [{ name: 'pets', version: declaration }],
      sources: [],
      installations: [capture('b'), selected],
      origin: changed === 'HTTPS' ? undefined : capture('b'),
      materials: [
        {
          id: 'pets',
          name: 'pets',
          version: '1.0.0',
          graph: selected.members!.map(({ name, version, resolved, integrity }) => ({
            name,
            version,
            resolved,
            integrity,
            dependencies: {},
          })),
          ruleCatalog: { members: selected.members!, ruleSets: [] },
        },
      ],
    }),
  ).toMatchObject({ catalog: selected, installation: undefined })
})

it.each([
  [
    'git+https://example.test/team/pets.git#' + 'a'.repeat(40),
    'git+https://example.test/team/pets.git#' + 'b'.repeat(40),
  ],
  ['https://example.test/pets.tgz', 'https://example.test/other.tgz'],
])('rejects incompatible or unresolved origin pins for %s', (spec, resolved) => {
  const member = {
    name: 'pets',
    version: '1.0.0',
    projectId: 'pets',
    namespace: 'pets',
    direct: true,
    dependencies: [],
    requiredBy: [],
  }
  const origin: ManagedReadyEnvironmentInstallation = {
    status: 'ready',
    installationId: 'origin',
    contentRevision: 'origin',
    draftRevision: 'origin',
    workspaceId: 'test',
    environmentId: 'test',
    createdAt: 0,
    packages: [],
    document: {
      id: 'test',
      name: 'Test',
      schemaVersion: 2,
      sources: [],
      packages: { pets: spec },
      rules: { schemaVersion: 1 },
      requires: {},
    },
    members: [{ ...member, resolved }],
  }
  for (const members of [origin.members, [member], [{ ...member, name: 'unrelated' }]]) {
    expect(
      resolveDraftContent({
        rows: [{ name: 'pets', version: spec }],
        sources: [],
        materials: [],
        origin: { ...origin, members },
        installations: [origin],
      }),
    ).toMatchObject({ catalog: undefined, installation: undefined })
  }
})

it('includes installed Git and HTTPS packages in the draft rule preview by source', () => {
  const repository = 'https://example.test/team/pets.git'
  const tarball = 'https://example.test/marks.tgz'
  const git = `git+${repository}#semver:^1.0.0`
  const material = (name: string, version: string, resolved: string): EditorPackage => ({
    id: `${name}@${version}`,
    name,
    version,
    graph: [{ name, version, resolved, dependencies: {} }],
    ruleCatalog: {
      members: [{ name, version, projectId: name, namespace: name, direct: true, dependencies: [], requiredBy: [] }],
      ruleSets: [],
    },
  })
  const result = resolveDraftContent({
    rows: [
      { name: 'pets', version: git },
      { name: 'marks', version: tarball },
    ],
    materials: [
      material('pets', '1.9.0', `git+https://example.test/other/pets.git#${'a'.repeat(40)}`),
      material('pets', '1.2.0', `git+${repository}#${'b'.repeat(40)}`),
      material('marks', '2.0.0', tarball),
    ],
    sources: [],
    installations: [],
  })
  expect(result.packages).toMatchObject([
    { name: 'pets', version: '1.2.0' },
    { name: 'marks', version: '2.0.0' },
  ])
})
