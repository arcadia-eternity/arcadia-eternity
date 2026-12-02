import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { create } from 'tar'
import YAML from 'yaml'
import { buildWorkshopIssueForm, parseIndex } from '@arcadia-eternity/pack-loader/workshop'
import { prepareWorkshopIssueSubmission } from '@arcadia-eternity/content-sdk/workspace'
import {
  buildRegistrySite,
  checkRegistrySource,
  checkReleaseManifest,
  loadRegistrySource,
} from '../src/workshop-registry.ts'
import { prepareWorkshopSubmission, workshopDeclaration } from '../src/workshop-author.ts'
import { workshopCli } from '../src/workshop-cli.ts'
import { commitGitRelease } from '../src/release-branch.ts'

const exec = promisify(execFile)
const signal = new AbortController().signal

const declaration = (overrides = {}) => ({
  id: 'demo.pets',
  kind: 'package',
  name: '@demo/pets',
  source: { type: 'git', url: 'https://github.com/demo/pets' },
  title: 'Pets',
  summary: 'Creatures.',
  authors: ['demo'],
  tags: ['pets'],
  ...overrides,
})
const packageManifest = (version, overrides = {}) => ({
  name: '@demo/pets',
  version,
  arcadia: { formatVersion: 1, projectId: 'pets', namespace: 'pets', content: 'content.json' },
  ...overrides,
})

async function scratch(t, prefix) {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}
async function registry(t, projects = [declaration()], revocations) {
  const directory = await scratch(t, 'arcadia-registry-')
  await mkdir(join(directory, 'projects'))
  await writeFile(join(directory, 'registry.json'), JSON.stringify({ registry: 'official' }))
  for (const project of projects)
    await writeFile(join(directory, 'projects', project.id + '.json'), JSON.stringify(project))
  if (revocations) await writeFile(join(directory, 'revocations.json'), JSON.stringify(revocations))
  return directory
}
async function writeDeclaration(directory, file, project) {
  const target = join(directory, file)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, JSON.stringify(project))
}
const rejects = (promise, code) => assert.rejects(promise, { code })

test('builds a plain index from reviewed declarations and revocations', async t => {
  const revocation = { name: '@demo/pets', version: '1.0.0', reason: 'broken', revokedAt: '2026-11-01T00:00:00.000Z' }
  const directory = await registry(
    t,
    [declaration(), declaration({ id: 'demo.cup', kind: 'environment', name: '@demo/cup', source: { type: 'npm' } })],
    [revocation],
  )
  const source = await loadRegistrySource(directory)
  assert.deepEqual(
    source.projects.map(project => [project.id, project.source.type, project.official]),
    [
      ['demo.cup', 'npm', false],
      ['demo.pets', 'git', false],
    ],
  )
  const out = join(directory, 'site')
  await buildRegistrySite(source, out, Date.parse('2026-11-29T00:00:00.000Z'))
  const index = parseIndex(JSON.parse(await readFile(join(out, 'index.json'), 'utf8')))
  assert.equal(index.registry, 'official')
  assert.equal(index.generatedAt, '2026-11-29T00:00:00.000Z')
  assert.deepEqual(index.revocations, [revocation])
  assert.equal(await readFile(join(out, '.nojekyll'), 'utf8'), '')
})

test('rejects malformed, misnamed and duplicate declarations', async t => {
  for (const [projects, code] of [
    [[{ ...declaration(), releases: [] }], 'WORKSHOP_DECLARATION_INVALID'],
    [[declaration({ source: { type: 'git', url: 'http://github.com/demo/pets' } })], 'WORKSHOP_DECLARATION_INVALID'],
    [
      [declaration({ source: { type: 'git', url: 'https://user:pw@github.com/demo/pets' } })],
      'WORKSHOP_DECLARATION_INVALID',
    ],
    [[declaration(), declaration({ id: 'other.pets' })], 'WORKSHOP_DECLARATION_DUPLICATE'],
  ])
    await rejects(loadRegistrySource(await registry(t, projects)), code)
  const directory = await registry(t)
  await writeFile(
    join(directory, 'projects', 'wrong.json'),
    JSON.stringify(declaration({ id: 'demo.cup', name: '@demo/cup' })),
  )
  await rejects(loadRegistrySource(directory), 'WORKSHOP_DECLARATION_INVALID')
})

test('grouped and mixed sources build byte-identical indexes in the old global filename order', async t => {
  const packageProject = declaration({ id: 'demo' })
  const environmentProject = declaration({ id: 'demo-cup', kind: 'environment', name: '@demo/cup' })
  const extra = declaration({ id: 'demo.pets', name: '@demo/other', featured: true })
  const revocations = [{ name: '@demo/pets', version: '*', reason: 'broken', revokedAt: '2026-11-01T00:00:00.000Z' }]
  const flat = await registry(t, [packageProject, environmentProject, extra], revocations)
  const grouped = await registry(t, [], revocations)
  const mixed = await registry(t, [extra], revocations)
  await writeFile(join(flat, 'projects', 'README.md'), 'Legacy registry notes')
  for (const directory of [grouped, mixed]) {
    await writeDeclaration(directory, 'projects/packages/demo.json', packageProject)
    await writeDeclaration(directory, 'projects/environments/demo-cup.json', environmentProject)
  }
  await writeDeclaration(grouped, 'projects/packages/demo.pets.json', extra)
  const bytes = []
  for (const directory of [flat, grouped, mixed]) {
    const out = join(directory, 'site')
    const source = await loadRegistrySource(directory)
    assert.deepEqual(
      source.projects.map(project => project.id),
      ['demo-cup', 'demo', 'demo.pets'],
    )
    const checked = await checkRegistrySource(source, {
      projects: [environmentProject.id, packageProject.id],
      versions: async () => [{ version: '1.0.0' }],
      read: async ({ kind, name }, version) => ({
        name,
        version,
        [kind === 'package' ? 'arcadia' : 'arcadiaEnvironment']: {},
      }),
    })
    assert.deepEqual(
      checked,
      [environmentProject.id, packageProject.id].map(project => ({
        project,
        verified: ['1.0.0'],
        diagnostics: [],
      })),
    )
    await buildRegistrySite(source, out, Date.parse('2026-11-29T00:00:00.000Z'))
    bytes.push(await readFile(join(out, 'index.json')))
  }
  assert.deepEqual(bytes[1], bytes[0])
  assert.deepEqual(bytes[2], bytes[0])
})

test('rejects duplicate declarations across layouts and kind mismatches in both groups', async t => {
  const packageProject = declaration()
  const environmentProject = declaration({ id: 'demo.cup', kind: 'environment', name: '@demo/cup' })
  for (const [file, project, code, detail] of [
    ['projects/packages/demo.pets.json', packageProject, 'WORKSHOP_DECLARATION_DUPLICATE', 'id demo.pets'],
    [
      'projects/environments/demo.cup.json',
      { ...environmentProject, name: packageProject.name },
      'WORKSHOP_DECLARATION_DUPLICATE',
      'name @demo/pets',
    ],
    [
      'projects/environments/demo.pets.json',
      packageProject,
      'WORKSHOP_DECLARATION_INVALID',
      'belongs at projects/packages/demo.pets.json',
    ],
    [
      'projects/packages/demo.cup.json',
      environmentProject,
      'WORKSHOP_DECLARATION_INVALID',
      'belongs at projects/environments/demo.cup.json',
    ],
    ['projects/packages/wrong.json', packageProject, 'WORKSHOP_DECLARATION_INVALID', 'file name must equal id'],
  ]) {
    const directory = await registry(t)
    await writeDeclaration(directory, file, project)
    await assert.rejects(loadRegistrySource(directory), error => {
      assert.equal(error.code, code)
      assert.ok(error.message.includes(file), error.message)
      assert.ok(error.message.includes(detail), error.message)
      if (code === 'WORKSHOP_DECLARATION_DUPLICATE') assert.ok(error.message.includes('projects/demo.pets.json'))
      return true
    })
  }

  const grouped = await registry(t, [])
  await writeDeclaration(grouped, 'projects/packages/demo.pets.json', packageProject)
  await writeDeclaration(grouped, 'projects/environments/demo.pets.json', {
    ...environmentProject,
    id: packageProject.id,
  })
  await rejects(loadRegistrySource(grouped), 'WORKSHOP_DECLARATION_DUPLICATE')
})

test('rejects unexpected folders, case variants, and linked declaration directories', async t => {
  for (const [file, createEntry] of [
    ['projects/Packages', mkdir],
    ['projects/custom', mkdir],
    ['projects/packages/extra', mkdir],
    ['projects/environments/demo.cup.json', mkdir],
    ['projects/environments', file => writeFile(file, '')],
    ['projects/demo.pets.JSON', file => writeFile(file, '{}')],
    ['projects/packages/demo.pets.JSON', file => writeFile(file, '{}')],
    ['projects/packages/demo.pets.jsonc', file => writeFile(file, '{}')],
  ]) {
    const directory = await registry(t, [])
    const target = join(directory, file)
    await mkdir(dirname(target), { recursive: true })
    await createEntry(target)
    await assert.rejects(loadRegistrySource(directory), {
      code: 'WORKSHOP_DECLARATION_INVALID',
      message: `${file}: unexpected entry`,
    })
  }
  for (const root of ['projects', 'projects/packages']) {
    const directory = await registry(t)
    const backing = join(directory, 'backing')
    if (root === 'projects') await rename(join(directory, 'projects'), backing)
    else await mkdir(backing)
    await symlink(backing, join(directory, root), 'junction')
    await assert.rejects(loadRegistrySource(directory), {
      code: 'WORKSHOP_DECLARATION_INVALID',
      message: `${root}: unexpected entry`,
    })
  }
  if (process.platform !== 'win32') {
    const directory = await registry(t, [])
    const backing = join(directory, 'real.json')
    await writeFile(backing, JSON.stringify(declaration()))
    const file = 'projects/demo.pets.json'
    await symlink(backing, join(directory, file))
    await assert.rejects(loadRegistrySource(directory), {
      code: 'WORKSHOP_DECLARATION_INVALID',
      message: `${file}: unexpected entry`,
    })
  }
})

test('release rules: identity, kind, prebuilt effects, no lifecycle scripts, shareable dependencies', () => {
  const project = { kind: 'package', name: '@demo/pets', source: { type: 'git', url: 'https://github.com/demo/pets' } }
  const npmProject = { ...project, source: { type: 'npm' } }
  checkReleaseManifest(npmProject, '1.0.0', packageManifest('1.0.0', { scripts: { build: 'tsc', prepare: 'x' } }))
  assert.throws(
    () => checkReleaseManifest(npmProject, '1.0.0', packageManifest('1.0.0', { scripts: { postinstall: 'x' } })),
    { code: 'WORKSHOP_LIFECYCLE_SCRIPT' },
  )
  checkReleaseManifest(
    project,
    '1.0.0',
    packageManifest('1.0.0', {
      dependencies: {
        '@demo/nature': 'git+https://github.com/demo/nature.git#semver:^1.2.0',
        '@demo/forest': '>=1.5 <2',
        '@demo/asset': 'https://github.com/demo/asset/releases/download/v1.0.0/asset-1.0.0.tgz',
      },
    }),
  )
  for (const [manifest, code] of [
    [packageManifest('1.0.1'), 'SOURCE_PACKAGE_IDENTITY_MISMATCH'],
    [packageManifest('1.0.0', { name: '@evil/pets' }), 'SOURCE_PACKAGE_IDENTITY_MISMATCH'],
    [packageManifest('1.0.0', { scripts: { prepare: 'node build.js' } }), 'WORKSHOP_LIFECYCLE_SCRIPT'],
    [packageManifest('1.0.0', { arcadia: undefined, arcadiaEnvironment: {} }), 'WORKSHOP_KIND_MISMATCH'],
    [packageManifest('1.0.0', { arcadia: { effects: 'effects' } }), 'WORKSHOP_EFFECT_ARTIFACT_REQUIRED'],
    [packageManifest('1.0.0', { dependencies: { x: 'github:demo/x#main' } }), 'WORKSHOP_DEPENDENCY_INVALID'],
    [packageManifest('1.0.0', { dependencies: { x: 'file:../x' } }), 'WORKSHOP_DEPENDENCY_INVALID'],
    [
      packageManifest('1.0.0', { peerDependencies: { x: 'git+ssh://git@github.com/demo/x.git#semver:1' } }),
      'WORKSHOP_DEPENDENCY_INVALID',
    ],
  ])
    assert.throws(() => checkReleaseManifest(project, '1.0.0', manifest), { code }, JSON.stringify(manifest))
})

test('pull-request check verifies the latest live versions of each declaration', async t => {
  const source = await loadRegistrySource(await registry(t))
  const read = []
  const options = {
    versions: async () => [
      { version: '1.1.0', commit: 'b'.repeat(40) },
      { version: '1.0.0', commit: 'a'.repeat(40) },
    ],
    read: async (project, version) => {
      read.push(`${project.name}@${version}`)
      return version === '1.1.0' ? packageManifest(version, { scripts: { install: 'x' } }) : packageManifest(version)
    },
    signal,
  }
  const [result] = await checkRegistrySource(source, options)
  assert.deepEqual(result.verified, ['1.0.0'])
  assert.equal(result.diagnostics[0].code, 'WORKSHOP_LIFECYCLE_SCRIPT')
  assert.deepEqual(read, ['@demo/pets@1.1.0', '@demo/pets@1.0.0'])
  const [empty] = await checkRegistrySource(source, { ...options, versions: async () => [] })
  assert.equal(empty.diagnostics[0].code, 'WORKSHOP_RELEASE_MISSING')
  await rejects(checkRegistrySource(source, { ...options, projects: ['missing'] }), 'WORKSHOP_PROJECT_UNKNOWN')
})

test('an author declaration defaults to the Git repository and passes the Registry loader', async t => {
  const directory = await scratch(t, 'arcadia-workshop-author-')
  const manifest = {
    name: '@demo/cup',
    version: '1.0.0',
    license: 'MIT',
    description: 'A small cup.',
    repository: { type: 'git', url: 'git+https://github.com/demo/cup.git' },
    arcadiaEnvironment: { schemaVersion: 2, id: 'cup', name: 'Demo cup', sources: [], rules: {}, requires: {} },
  }
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  const options = {
    versions: async () => [{ version: '1.0.0', commit: 'a'.repeat(40) }],
    read: async () => ({ ...manifest, repository: undefined }),
    signal,
  }
  const submission = await prepareWorkshopSubmission(directory, { id: 'demo.cup', tags: ['cup'] }, options)
  assert.deepEqual(submission.declaration, {
    id: 'demo.cup',
    kind: 'environment',
    name: '@demo/cup',
    source: { type: 'git', url: 'https://github.com/demo/cup' },
    title: 'Demo cup',
    summary: 'A small cup.',
    authors: ['demo'],
    license: 'MIT',
    tags: ['cup'],
  })
  assert.equal(submission.file, 'projects/environments/demo.cup.json')
  assert.deepEqual(submission.check, { project: 'demo.cup', verified: ['1.0.0'], diagnostics: [] })
  const npm = await prepareWorkshopSubmission(directory, { id: 'demo.cup', npm: true }, options)
  assert.deepEqual(npm.declaration.source, { type: 'npm' })

  const registryDirectory = await registry(t, [])
  await writeDeclaration(registryDirectory, submission.file, submission.declaration)
  assert.equal((await loadRegistrySource(registryDirectory)).projects[0].name, '@demo/cup')
})

test('verified releases produce the official issue form with a round-trippable plain JSON declaration', async t => {
  const directory = await scratch(t, 'arcadia-workshop-issue-')
  const manifest = packageManifest('1.0.0', { repository: 'https://gitlab.com/demo/pets.git' })
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  const options = {
    versions: async () => [{ version: '1.0.0' }],
    read: async () => manifest,
    signal,
  }
  const input = {
    id: 'demo.pets',
    title: '宠物 🐾 / & #1 + ?=%',
    summary: '中文 + 🐾\n"pets" & template=other#fragment %PATH%',
    authors: ['甲', '乙'],
    tags: ['pets', '动物'],
  }
  for (const npm of [false, true]) {
    const submit = await prepareWorkshopIssueSubmission(directory, { ...input, npm }, options)
    const { url, requiresPaste, ...preflight } = submit
    assert.deepEqual(preflight, await prepareWorkshopSubmission(directory, { ...input, npm }, options))
    assert.equal(submit.file, 'projects/packages/demo.pets.json')
    assert.equal(requiresPaste, false)
    const issue = new URL(url)
    assert.equal(issue.origin + issue.pathname, 'https://github.com/arcadia-eternity/arcadia-workshop/issues/new')
    assert.equal(issue.username + issue.password + issue.hash, '')
    assert.deepEqual(
      [...issue.searchParams],
      [
        ['template', 'workshop-submit.yml'],
        ['title', `[Workshop] 申请收录：${input.title}`],
        ['declaration', JSON.stringify(submit.declaration)],
      ],
    )
  }
  const summary = '宠物'.repeat(250)
  const long = await prepareWorkshopIssueSubmission(directory, { ...input, summary }, options)
  assert.equal(long.requiresPaste, true)
  assert.deepEqual(
    [...new URL(long.url).searchParams],
    [
      ['template', 'workshop-submit.yml'],
      ['title', `[Workshop] 申请收录：${input.title}`],
    ],
  )
  assert.ok(long.url.length <= 2000)
  assert.equal(long.declaration.summary, summary)

  const invalid = await prepareWorkshopIssueSubmission(directory, input, {
    ...options,
    read: async () => ({ ...manifest, scripts: { install: 'exit 1' } }),
  })
  assert.equal(invalid.error.code, 'WORKSHOP_RELEASE_REQUIRED')
  assert.match(invalid.error.message, /git remote get-url --push --all "\$remote"/)
  assert.match(invalid.error.message, /Every destination must match an approved target/)
  assert.match(invalid.error.message, /Stop if any destination is unapproved or uncertain/)
  assert.match(invalid.error.message, /arcadia-content release git "\$archive" --remote "\$remote" --push/)
  assert.equal(invalid.check.diagnostics[0].code, 'WORKSHOP_LIFECYCLE_SCRIPT')
  assert.equal(Object.hasOwn(invalid, 'url'), false)
})

test('issue title normalization bounds Unicode and keeps the declaration intact', () => {
  const project = declaration({ title: ` \r\n${'宠'.repeat(79)}🐾𠮷\u2028 `, summary: '宠物'.repeat(250) })
  const { url, requiresPaste } = buildWorkshopIssueForm(project)
  assert.equal(requiresPaste, true)
  assert.ok(url.length <= 2000)
  assert.equal(new URL(url).searchParams.get('title'), `[Workshop] 申请收录：${'宠'.repeat(79)}🐾`)

  const multiline = declaration({ title: ' 宠物\r\n训练\u2028+\uD800 ' })
  const params = new URL(buildWorkshopIssueForm(multiline).url).searchParams
  assert.equal(params.get('title'), '[Workshop] 申请收录：宠物 训练 +�')
  assert.equal(params.get('declaration'), JSON.stringify(multiline))
})

test('headless workshop submit reports a missing npm release and preserves declare JSON', async t => {
  const directory = await scratch(t, 'arcadia-workshop-cli-')
  await writeFile(join(directory, 'package.json'), JSON.stringify(packageManifest('1.0.0')))
  const cli = fileURLToPath(new URL('../bin/arcadia-content.mjs', import.meta.url))
  // Use the built CLI with an empty npm metadata response, independent of the network.
  const preload = 'data:text/javascript,globalThis.fetch = async () => Response.json({ versions: {} })'
  const run = operation =>
    exec(process.execPath, [
      '--import',
      preload,
      cli,
      'workshop',
      operation,
      directory,
      '--id',
      'demo.pets',
      '--npm',
      ...(operation === 'submit' ? ['--no-open'] : []),
    ])
  let declared
  await assert.rejects(run('declare'), error => {
    assert.equal(error.code, 1)
    assert.equal(error.stderr, '')
    declared = JSON.parse(error.stdout)
    assert.deepEqual(Object.keys(declared), ['declaration', 'file', 'check', 'registry'])
    assert.equal(declared.file, 'projects/packages/demo.pets.json')
    assert.deepEqual(declared.declaration.source, { type: 'npm' })
    assert.equal(declared.check.diagnostics[0].code, 'WORKSHOP_RELEASE_MISSING')
    return true
  })
  await assert.rejects(run('submit'), error => {
    assert.equal(error.code, 1)
    assert.equal(error.stderr, '')
    const { error: failure, ...preflight } = JSON.parse(error.stdout)
    assert.deepEqual(preflight, declared)
    assert.equal(failure.code, 'WORKSHOP_RELEASE_REQUIRED')
    assert.match(failure.message, /public npm registry/)
    return true
  })
})

const openingCases = [
  { name: 'opens the printed URL after an interactive success', interactive: true, shouldOpen: true },
  { name: 'never opens after an interactive preflight failure', interactive: true, verified: false },
  { name: 'never opens headlessly even without --no-open', interactive: false },
  { name: 'never opens interactively with --no-open', interactive: true, noOpen: true },
]

for (const { name, interactive, verified = true, noOpen = false, shouldOpen = false } of openingCases) {
  test(`workshop submit ${name}`, async t => {
    const directory = await scratch(t, 'arcadia-workshop-open-')
    const manifest = packageManifest('1.0.0')
    await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
    const initialExitCode = process.exitCode
    t.after(() => {
      process.exitCode = initialExitCode
    })
    const stdout = t.mock.method(console, 'log', () => {})
    const open = t.mock.fn()
    await workshopCli(['submit', directory, '--id', 'demo.pets', '--npm', ...(noOpen ? ['--no-open'] : [])], {
      interactive,
      open,
      preflight: {
        versions: async () => (verified ? [{ version: '1.0.0' }] : []),
        read: async () => manifest,
      },
    })

    assert.equal(stdout.mock.callCount(), 1)
    const output = JSON.parse(stdout.mock.calls[0].arguments[0])
    assert.equal(process.exitCode, verified ? initialExitCode : 1)
    assert.equal(open.mock.callCount(), shouldOpen ? 1 : 0)
    if (verified) assert.match(output.url, /^https:\/\/github\.com\/arcadia-eternity\/arcadia-workshop\/issues\/new\?/)
    else {
      assert.equal(output.error.code, 'WORKSHOP_RELEASE_REQUIRED')
      assert.equal(Object.hasOwn(output, 'url'), false)
    }
    if (shouldOpen) assert.deepEqual(open.mock.calls[0].arguments, [output.url])
  })
}

test('the built CLI returns a headless issue URL using the configured bundled npm runtime', async t => {
  const directory = await scratch(t, 'arcadia-workshop-cli-')
  const manifest = packageManifest('1.0.0')
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  const archive = await releaseArchive(directory, manifest)
  const npm = join(directory, 'npm-cli.mjs')
  await writeFile(
    npm,
    `import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
assert.equal(process.argv[2], 'pack')
assert.ok(process.argv.includes('--ignore-scripts'))
assert.equal(process.argv.at(-1), '@demo/pets@1.0.0')
await copyFile(${JSON.stringify(archive)}, join(process.argv[process.argv.indexOf('--pack-destination') + 1], 'release.tgz'))
`,
  )
  const cli = fileURLToPath(new URL('../bin/arcadia-content.mjs', import.meta.url))
  const preload = 'data:text/javascript,globalThis.fetch = async () => Response.json({ versions: { "1.0.0": {} } })'
  const { stdout, stderr } = await exec(
    process.execPath,
    ['--import', preload, cli, 'workshop', 'submit', directory, '--id', 'demo.pets', '--npm'],
    { env: { ...process.env, ARCADIA_NPM_CLI: npm } },
  )
  assert.equal(stderr, '')
  const { check, declaration, file, requiresPaste, url } = JSON.parse(stdout)
  assert.equal(file, 'projects/packages/demo.pets.json')
  assert.deepEqual(check, { project: 'demo.pets', verified: ['1.0.0'], diagnostics: [] })
  assert.equal(requiresPaste, false)
  assert.equal(new URL(url).searchParams.get('title'), '[Workshop] 申请收录：pets')
  assert.deepEqual(JSON.parse(new URL(url).searchParams.get('declaration')), declaration)
})

test('author declarations need an owned package name, an HTTPS repository for Git and a valid project ID', () => {
  const base = { name: '@demo/pets', repository: 'https://gitlab.com/demo/pets', arcadia: { projectId: 'pets' } }
  assert.deepEqual(workshopDeclaration(base, { id: 'demo.pets' }).source, {
    type: 'git',
    url: 'https://gitlab.com/demo/pets',
  })
  assert.deepEqual(workshopDeclaration({ ...base, repository: undefined }, { id: 'demo.pets', npm: true }).source, {
    type: 'npm',
  })
  for (const [manifest, id, code] of [
    [{ ...base, name: '@arcadia-local/pets' }, 'demo.pets', 'WORKSHOP_NAME_REQUIRED'],
    [{ ...base, repository: 'git@github.com:demo/pets.git' }, 'demo.pets', 'WORKSHOP_REPOSITORY_REQUIRED'],
    [{ ...base, repository: undefined }, 'demo.pets', 'WORKSHOP_REPOSITORY_REQUIRED'],
    [{ name: '@demo/pets', repository: base.repository }, 'demo.pets', 'WORKSHOP_KIND_MISMATCH'],
    [base, 'Demo Pets', 'WORKSHOP_DECLARATION_INVALID'],
  ])
    assert.throws(() => workshopDeclaration(manifest, { id }), { code })
})

async function git(cwd, ...args) {
  return (await exec('git', args, { cwd })).stdout.trim()
}
async function releaseArchive(root, manifest, files = { 'content.json': '{}' }) {
  const build = await mkdtemp(join(root, 'build-'))
  await mkdir(join(build, 'package'))
  await writeFile(join(build, 'package/package.json'), JSON.stringify(manifest))
  for (const [name, text] of Object.entries(files)) await writeFile(join(build, 'package', name), text)
  const file = join(root, `release-${manifest.version}.tgz`)
  await create({ file, cwd: build, gzip: true }, ['package'])
  return file
}

test('manual release advances a published version once and preserves pinned candidates', async t => {
  const root = await scratch(t, 'arcadia-manual-release-')
  const remote = join(root, 'origin.git')
  const repo = join(root, 'source')
  await exec('git', ['init', '--bare', remote])
  await exec('git', ['init', '--initial-branch=main', repo])
  await git(repo, 'config', 'user.name', 'Test')
  await git(repo, 'config', 'user.email', 'test@example.org')
  await git(repo, 'remote', 'add', 'origin', remote)
  const manifest = { name: 'sample', version: '1.0.0' }
  await writeFile(join(repo, 'package.json'), JSON.stringify(manifest))
  await writeFile(
    join(repo, 'package-lock.json'),
    JSON.stringify({ ...manifest, lockfileVersion: 3, packages: { '': manifest } }),
  )
  await git(repo, 'add', '.')
  await git(repo, 'commit', '-m', 'source')
  await git(repo, 'tag', 'v1.0.0')
  await git(repo, 'push', 'origin', 'main', 'v1.0.0')
  const initial = await git(repo, 'rev-parse', 'HEAD')
  const file = new URL('../template/.github/workflows/release-pack.yml', import.meta.url)
  const step = YAML.parse(await readFile(file, 'utf8')).jobs.prepare.steps.find(step => step.id === 'version')
  const run = (source = '', integrity = '') =>
    exec('bash', ['-eu', '-o', 'pipefail', '-c', step.run], {
      cwd: repo,
      env: {
        ...process.env,
        SOURCE_COMMIT: source,
        EXPECTED_INTEGRITY: integrity,
        GITHUB_REF_TYPE: 'branch',
        GITHUB_REF_NAME: 'main',
        GITHUB_REF: 'refs/heads/main',
        GITHUB_OUTPUT: join(root, 'output'),
      },
    })
  for (const args of [
    [initial, ''],
    ['', 'sha512-pinned'],
  ]) {
    await assert.rejects(run(...args), error => error.stdout.includes('already released'))
  }
  await run()
  const next = await git(repo, 'rev-parse', 'HEAD')
  assert.notEqual(next, initial)
  assert.equal(await git(remote, 'rev-parse', 'refs/heads/main'), next)
  assert.equal(await git(remote, 'tag', '--list'), 'v1.0.0')
  const lock = JSON.parse(await readFile(join(repo, 'package-lock.json'), 'utf8'))
  assert.equal(lock.version, '1.0.1')
  assert.equal(lock.packages[''].version, '1.0.1')
  await run()
  assert.equal(await git(repo, 'rev-parse', 'HEAD'), next)
  assert.deepEqual((await readFile(join(root, 'output'), 'utf8')).trim().split('\n'), [
    `source=${next}`,
    `source=${next}`,
  ])
})

test('release git commits the archive to the release branch, tags it and never moves an existing tag', async t => {
  const root = await scratch(t, 'arcadia-release-git-')
  const repo = join(root, 'repo')
  const remote = join(root, 'remote.git')
  await exec('git', ['init', '--bare', '--initial-branch=main', remote])
  await mkdir(repo)
  await git(repo, 'init', '--initial-branch=main')
  await git(repo, 'config', 'user.name', 'Test')
  await git(repo, 'config', 'user.email', 'test@example.org')
  await git(repo, 'remote', 'add', 'origin', remote)
  await writeFile(join(repo, 'package.json'), JSON.stringify({ ...packageManifest('1.0.0'), scripts: { build: 'x' } }))
  await writeFile(join(repo, 'source.ts'), 'export {}\n')
  await git(repo, 'add', '.')
  await git(repo, 'commit', '-m', 'source')
  const source = await git(repo, 'rev-parse', 'HEAD')

  const first = await commitGitRelease(repo, await releaseArchive(root, packageManifest('1.0.0')), { push: true })
  assert.deepEqual(
    { ...first, commit: undefined },
    {
      version: '1.0.0',
      tag: 'v1.0.0',
      branch: 'release',
      commit: undefined,
      source,
      pushed: true,
    },
  )
  assert.equal(await git(repo, 'rev-parse', 'HEAD'), source)
  assert.equal(await git(repo, 'status', '--porcelain'), '')
  assert.equal(await git(remote, 'rev-parse', 'v1.0.0^{commit}'), first.commit)
  assert.deepEqual((await git(remote, 'ls-tree', '--name-only', 'release')).split('\n'), [
    'content.json',
    'package.json',
  ])
  assert.match(await git(remote, 'log', '-1', '--format=%B', 'release'), new RegExp('Source-Commit: ' + source))

  await rejects(commitGitRelease(repo, await releaseArchive(root, packageManifest('1.0.0'))), 'RELEASE_TAG_EXISTS')
  await rejects(
    commitGitRelease(repo, await releaseArchive(root, { ...packageManifest('1.0.1'), scripts: { prepare: 'x' } })),
    'RELEASE_ARCHIVE_INVALID',
  )
  await writeFile(join(repo, 'source.ts'), 'export const changed = 1\n')
  await rejects(commitGitRelease(repo, await releaseArchive(root, packageManifest('1.0.1'))), 'RELEASE_SOURCE_DIRTY')
  await git(repo, 'commit', '-am', 'change')

  const second = await commitGitRelease(repo, await releaseArchive(root, packageManifest('1.0.1')), { push: true })
  assert.equal(await git(remote, 'rev-parse', 'release^'), first.commit)
  assert.equal(await git(remote, 'rev-parse', 'v1.0.0^{commit}'), first.commit)
  assert.equal(await git(remote, 'rev-parse', 'v1.0.1^{commit}'), second.commit)
})

test('release git pushes from a shallow main checkout and fast-forwards a stale local release ref', async t => {
  const root = await scratch(t, 'arcadia-release-shallow-')
  const remote = join(root, 'origin.git')
  const seed = join(root, 'seed')
  const clone = join(root, 'clone')
  await git(root, 'init', '--bare', '--initial-branch=main', remote)
  await git(root, 'clone', remote, seed)
  const identity = async repo => {
    await git(repo, 'config', 'user.name', 'Test')
    await git(repo, 'config', 'user.email', 'test@example.org')
  }
  await identity(seed)
  await git(seed, 'commit', '--allow-empty', '-m', 'source')
  await git(seed, 'push', 'origin', 'main')
  const release = async (repo, version) =>
    commitGitRelease(repo, await releaseArchive(root, packageManifest(version)), { push: true })
  const first = await release(seed, '0.1.0')

  await git(root, 'clone', '--depth=1', '--no-tags', '--branch=main', `file://${remote}`, clone)
  await identity(clone)
  await assert.rejects(git(clone, 'show-ref', '--verify', 'refs/heads/release'))
  const second = await release(clone, '0.2.0')
  const assertRefs = async (repo, tag, commit, parent) => {
    assert.equal(await git(repo, 'rev-parse', 'refs/heads/release'), commit)
    assert.equal(await git(repo, 'rev-parse', `refs/tags/${tag}`), commit)
    assert.equal(await git(repo, 'rev-parse', 'refs/heads/release^'), parent)
  }
  await assertRefs(clone, second.tag, second.commit, first.commit)
  await assertRefs(remote, second.tag, second.commit, first.commit)
  assert.equal(await git(remote, 'rev-parse', 'refs/tags/v0.1.0'), first.commit)

  assert.equal(await git(seed, 'rev-parse', 'refs/heads/release'), first.commit)
  const third = await release(seed, '0.3.0')
  await assertRefs(seed, third.tag, third.commit, second.commit)
  await assertRefs(remote, third.tag, third.commit, second.commit)
})
