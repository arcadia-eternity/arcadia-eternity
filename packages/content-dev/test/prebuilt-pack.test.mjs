import { test } from 'node:test'
import { gzipSync, gunzipSync } from 'node:zlib'
import { normalizeReleaseArchive, releasePayload } from '../release-payload.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, copyFile, symlink } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { create, extract } from 'tar'
import { nativeBuildIdentity } from '@arcadia-eternity/battle/build'
import {
  createWorkshopCoverThumbnail,
  prepareNpmProject,
  resolveNpmInvocation,
} from '@arcadia-eternity/pack-loader/node'
import {
  WORKSHOP_COVER_FILE,
  WORKSHOP_COVER_MAX_BYTES,
  WORKSHOP_COVER_THUMB_FILE,
} from '@arcadia-eternity/pack-loader/workshop'
import loader from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }
import { packBuiltProject } from '../src/pack-project.ts'
import { AuthorWorkspace } from '../src/workspace.ts'
import { workshopDeclaration } from '../src/workshop-author.ts'
import { checkReleaseManifest } from '../src/workshop-registry.ts'
import { commitGitRelease } from '../src/release-branch.ts'
import { invalidWorkshopCover, unrelatedWorkshopCover, workshopCover } from './fixtures/workshop-cover.mjs'

const exec = promisify(execFile)
async function fixture(t, { files = ['dist/content.json'] } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-prebuilt-pack-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const project = join(root, 'author'),
    cache = join(root, 'cache')
  await mkdir(join(project, 'dist'), { recursive: true })
  await mkdir(join(project, 'node_modules', 'artifact-helper'), { recursive: true })
  const manifest = {
    name: '@test/prebuilt-pack',
    engines: { arcadia: '^' + loader.arcadiaEngineVersion },
    version: '1.0.0',
    type: 'module',
    files,
    devDependencies: { 'artifact-helper': '1.0.0' },
    scripts: { prepack: 'exit 99', postinstall: 'exit 99' },
    arcadia: {
      formatVersion: 1,
      projectId: 'prebuilt-pack',
      namespace: 'prebuilt-pack',
      content: 'dist/content.json',
      effects: 'dist/effects.js',
      sdkApi: 6,
    },
  }
  const original = JSON.stringify(manifest, null, 2) + '\n'
  await writeFile(join(project, 'package.json'), original)
  await writeFile(
    join(project, 'dist/content.json'),
    JSON.stringify({ data: { skills: [], marks: [], species: [], behaviors: [] } }),
  )
  await writeFile(
    join(project, 'node_modules/artifact-helper/package.json'),
    JSON.stringify({ name: 'artifact-helper', version: '1.0.0', type: 'module', main: 'index.js' }),
  )
  await writeFile(
    join(project, 'node_modules/artifact-helper/index.js'),
    'export const bundled = "DEPENDENCY_BUNDLED_IN_ARTIFACT";\n',
  )
  await writeFile(
    join(project, 'dist/effects.js'),
    `import {bundled} from 'artifact-helper';
globalThis.__arcadiaPrebuiltPackExecuted = true;
throw new Error('AUTHOR_MODULE_MUST_NOT_EXECUTE_DURING_PACK_OR_PREPARATION: ' + bundled);
export function createEffects(){return [bundled]}
`,
  )
  return { root, project, cache, original }
}

test('author packaging embeds a closed effect artifact and clean consumers prepare without compiling or executing', async t => {
  const { root, project, cache, original } = await fixture(t)
  const packed = await packBuiltProject(project, { cache })
  assert.equal(await readFile(join(project, 'package.json'), 'utf8'), original)
  assert.equal(globalThis.__arcadiaPrebuiltPackExecuted, undefined)
  assert.ok(packed.integrity)
  assert.equal(
    packed.files.some(file => file.path === WORKSHOP_COVER_FILE),
    false,
  )
  assert.ok(packed.files.some(file => file.path === 'dist/arcadia-effects.json'))
  assert.equal(
    packed.files.some(file => file.path === 'dist/effects.js'),
    false,
  )
  await assert.rejects(readFile(join(project, 'dist/arcadia-effects.json')), { code: 'ENOENT' })

  const consumer = join(root, 'consumer')
  await mkdir(consumer)
  await copyFile(join(project, packed.filename), join(consumer, 'content.tgz'))
  await writeFile(
    join(consumer, 'package.json'),
    JSON.stringify({
      name: 'clean-consumer',
      private: true,
      dependencies: { '@test/prebuilt-pack': 'file:content.tgz' },
    }),
  )
  const npm = await resolveNpmInvocation([
    'install',
    '--offline',
    '--ignore-scripts',
    '--omit=dev',
    '--no-audit',
    '--no-fund',
    '--cache',
    cache,
  ])
  await exec(npm.file, npm.args, { cwd: consumer })
  const installed = join(consumer, 'node_modules/@test/prebuilt-pack')
  const published = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
  assert.equal(published.arcadia.effectArtifact, 'dist/arcadia-effects.json')
  assert.equal(published.arcadia.effects, undefined)
  const artifact = JSON.parse(await readFile(join(installed, published.arcadia.effectArtifact), 'utf8'))
  assert.equal(artifact.packageId, '@test/prebuilt-pack')
  assert.match(artifact.source, /DEPENDENCY_BUNDLED_IN_ARTIFACT/)
  assert.match(artifact.source, /AUTHOR_MODULE_MUST_NOT_EXECUTE/)
  await assert.rejects(readFile(join(consumer, 'node_modules/artifact-helper/package.json')), { code: 'ENOENT' })
  for (const profile of ['self-hosted', 'official']) {
    const environment = await prepareNpmProject(
      consumer,
      {
        build: nativeBuildIdentity,
        base: { marks: [], skills: [], species: [] },
        templates: [],
      },
      { policy: { profile } },
      { effectPreparation: 'prebuilt-only' },
    )
    try {
      assert.ok(environment.revision)
      assert.equal(environment.sandbox.modules.at(-1).artifact.source, artifact.source)
      assert.equal(globalThis.__arcadiaPrebuiltPackExecuted, undefined)
    } finally {
      await environment.dispose()
    }
  }
})

test('packaging keeps compiled dist files and leaves the author manifest unchanged', async t => {
  const { project, cache, original } = await fixture(t, { files: ['dist'] })
  const packed = await packBuiltProject(project, { cache })
  assert.ok(packed.files.some(file => file.path === 'dist/effects.js'))
  assert.ok(packed.files.some(file => file.path === 'dist/arcadia-effects.json'))
  assert.equal(await readFile(join(project, 'package.json'), 'utf8'), original)
})

test('normal packaging and the release-template file list include the root cover outside the npm allowlist', async t => {
  const { project, cache } = await fixture(t, { files: ['dist'] })
  const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
  manifest.license = 'MIT'
  await writeFile(join(project, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(project, 'LICENSE'), 'MIT\n')
  await writeFile(join(project, WORKSHOP_COVER_THUMB_FILE), 'stale thumbnail')
  await writeFile(join(project, WORKSHOP_COVER_FILE), workshopCover)
  const packed = await packBuiltProject(project, { cache })
  const archive = join(project, packed.filename)
  const extract = entry => exec('tar', ['-xOf', archive, `package/${entry}`], { encoding: 'buffer' })
  assert.deepEqual((await extract(WORKSHOP_COVER_FILE)).stdout, workshopCover)
  assert.deepEqual((await extract(WORKSHOP_COVER_THUMB_FILE)).stdout, await createWorkshopCoverThumbnail(workshopCover))
  assert.equal(await readFile(join(project, WORKSHOP_COVER_THUMB_FILE), 'utf8'), 'stale thumbnail')
  const staged = JSON.parse((await extract('package.json')).stdout)
  const workflowFiles = releasePayload(
    staged,
    packed.files.map(file => file.path),
  ).files
  assert.ok(workflowFiles.includes(WORKSHOP_COVER_FILE))
  assert.ok(workflowFiles.includes(WORKSHOP_COVER_THUMB_FILE))
})

test('ordinary packs omit a source thumbnail when the original is missing', async t => {
  const { project, cache } = await fixture(t, { files: ['dist', WORKSHOP_COVER_THUMB_FILE] })
  await writeFile(join(project, WORKSHOP_COVER_THUMB_FILE), workshopCover)
  const packed = await packBuiltProject(project, { cache })
  assert.ok(!packed.files.some(file => [WORKSHOP_COVER_FILE, WORKSHOP_COVER_THUMB_FILE].includes(file.path)))
})

test('packing rejects an invalid or oversized cover and refuses even a dangling cover symlink', async t => {
  const { project, cache } = await fixture(t)
  const file = join(project, WORKSHOP_COVER_FILE)
  const largeDimensions = Buffer.from(workshopCover)
  largeDimensions.writeUInt32BE(4097, 16)
  const badIhdr = Buffer.from(workshopCover)
  badIhdr.writeUInt32BE(12, 8)
  const badCrc = Buffer.from(workshopCover)
  badCrc[badCrc.length - 1] ^= 1
  for (const bytes of [
    Buffer.from('not a PNG'),
    largeDimensions,
    badIhdr,
    badCrc,
    invalidWorkshopCover,
    workshopCover.subarray(0, 33),
    Buffer.alloc(WORKSHOP_COVER_MAX_BYTES + 1),
  ]) {
    await writeFile(file, bytes)
    await assert.rejects(packBuiltProject(project, { cache }), { code: 'WORKSHOP_COVER_INVALID' })
  }
  await rm(file)
  await writeFile(join(project, WORKSHOP_COVER_FILE.toUpperCase()), workshopCover)
  await assert.rejects(packBuiltProject(project, { cache }), /exact lowercase filename/)
  await rm(join(project, WORKSHOP_COVER_FILE.toUpperCase()))
  if (process.platform !== 'win32') {
    await symlink(join(project, 'missing.png'), file)
    await assert.rejects(packBuiltProject(project, { cache }), { code: 'WORKSHOP_COVER_INVALID' })
  }
  assert.ok(!(await readdir(project)).some(name => name.endsWith('.tgz')))
})

test('published archives omit author sources, locales, configs, and unreferenced assets', async t => {
  const { project, cache } = await fixture(t, {
    files: ['dist', 'src', 'data', 'locales', 'assets', 'tsconfig.json'],
  })
  for (const directory of ['src/effects', 'data/species', 'locales/zh-CN', 'assets'])
    await mkdir(join(project, directory), { recursive: true })
  await Promise.all([
    writeFile(join(project, 'src/effects/example.ts'), 'export const source = true\n'),
    writeFile(join(project, 'data/species/example.yaml'), 'id: example\n'),
    writeFile(join(project, 'locales/zh-CN/species.yaml'), 'example: {name: Example}\n'),
    writeFile(join(project, 'assets/unreferenced.png'), 'not a real image'),
    writeFile(join(project, 'tsconfig.json'), '{}\n'),
  ])
  const packed = await packBuiltProject(project, { cache })
  const files = packed.files.map(file => file.path)
  assert.ok(files.includes('package.json'))
  assert.ok(files.includes('dist/content.json'))
  assert.ok(files.includes('dist/arcadia-effects.json'))
  assert.equal(
    files.some(file => /^(?:src|data|locales|assets)\//.test(file)),
    false,
  )
  assert.equal(files.includes('tsconfig.json'), false)
})

test('published archives include media referenced by the compiled presentation manifest', async t => {
  const { project, cache } = await fixture(t, { files: ['dist', 'assets'] })
  await mkdir(join(project, 'assets'), { recursive: true })
  await writeFile(join(project, 'assets/icon.png'), 'image')
  await writeFile(join(project, 'assets/unused.png'), 'image')
  const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
  manifest.arcadia.presentation = 'dist/presentation.json'
  await writeFile(join(project, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
  await writeFile(
    join(project, 'dist/presentation.json'),
    JSON.stringify({
      version: 2,
      bindings: [],
      locales: {},
      resources: [
        {
          kind: 'file',
          id: 'icon',
          source: 'assets/icon.png',
          mime: 'image/png',
          sha256: 'a'.repeat(64),
          bytes: 5,
        },
      ],
    }),
  )
  const packed = await packBuiltProject(project, { cache })
  const files = packed.files.map(file => file.path)
  assert.ok(files.includes('assets/icon.png'))
  assert.equal(files.includes('assets/unused.png'), false)
})

test('author packaging rejects effect source symlinks outside the project without changing its manifest', async t => {
  const { root, project, cache, original } = await fixture(t)
  await writeFile(join(root, 'outside.js'), 'export function createEffects(){return []}')
  await rm(join(project, 'dist/effects.js'))
  await symlink(join(root, 'outside.js'), join(project, 'dist/effects.js'))
  await assert.rejects(packBuiltProject(project, { cache }), /regular file inside the project/)
  assert.equal(await readFile(join(project, 'package.json'), 'utf8'), original)
})

test('author package staging cannot follow a linked private workspace directory', async t => {
  const { root, project, cache, original } = await fixture(t)
  const outside = join(root, 'outside')
  await mkdir(outside)
  await symlink(outside, join(project, '.arcadia'))
  await assert.rejects(packBuiltProject(project, { cache }), /staging must be a regular directory/)
  assert.deepEqual(await readdir(outside), [])
  assert.equal(await readFile(join(project, 'package.json'), 'utf8'), original)
})

test('the author pack CLI emits its existing receipt with the generated artifact', async t => {
  const { project, cache, original } = await fixture(t, { files: ['dist'] })
  await mkdir(join(project, 'src'))
  await mkdir(join(project, 'data'))
  await writeFile(
    join(project, 'src/effects.ts'),
    (await readFile(join(project, 'dist/effects.js'), 'utf8')) +
      '\ndeclare global { var __arcadiaPrebuiltPackExecuted: boolean }\n',
  )
  await writeFile(join(project, 'node_modules/artifact-helper/index.d.ts'), 'export const bundled: string\n')
  await writeFile(
    join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        rootDir: 'src',
        outDir: 'dist',
        types: [],
      },
      include: ['src/**/*.ts'],
    }),
  )
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
  const result = await exec(process.execPath, [cli, 'pack'], {
    cwd: project,
    env: { ...process.env, npm_config_cache: cache },
  })
  const receipt = JSON.parse(
    result.stdout
      .split('\n')
      .find(line => line.startsWith('ARCADIA_RESULT='))
      .slice('ARCADIA_RESULT='.length),
  )
  assert.ok(receipt.files.includes('dist/arcadia-effects.json'))
  assert.ok(receipt.integrity.startsWith('sha512-'))
  assert.match(receipt.shasum, /^[a-f0-9]{40}$/)
  assert.ok((await readFile(join(project, receipt.filename))).length > 0)
  assert.equal(await readFile(join(project, 'package.json'), 'utf8'), original)
})

test(
  'source changes after capture reject packaging and preserve the last successful archive',
  { timeout: 15000 },
  async t => {
    const { project, cache } = await fixture(t)
    const successful = await packBuiltProject(project, { cache })
    const previous = await readFile(join(project, successful.filename))
    let changed = false,
      finished = false
    const staging = join(project, '.arcadia/package-staging')
    const monitor = (async () => {
      while (!finished && !changed) {
        for (const entry of await readdir(staging)) {
          const exists = await readFile(join(staging, entry, 'package/dist/arcadia-effects.json')).then(
            () => true,
            error => {
              if (error.code === 'ENOENT') return false
              throw error
            },
          )
          if (!exists) continue
          changed = true
          await writeFile(
            join(project, 'dist/content.json'),
            '{"data":{"skills":[],"marks":[],"species":[],"behaviors":[]},"changed":true}',
          )
          break
        }
        if (!changed) await delay(5)
      }
    })()
    try {
      await assert.rejects(packBuiltProject(project, { cache }), /source changed during capture/)
      assert.ok(changed, 'the external edit was made after the closed artifact was staged')
      await monitor
      assert.deepEqual(await readFile(join(project, successful.filename)), previous)
      assert.deepEqual(await readdir(staging), [])
    } finally {
      finished = true
      await monitor
    }
  },
)

test('release mode prepares the staged archive and preserves the private author project', async t => {
  const { project, cache } = await fixture(t, { files: ['dist'] })
  const source = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
  const compatibleEngines = source.engines
  Object.assign(source, {
    private: true,
    license: 'MIT',
    repository: { type: 'git', url: 'https://github.com/example/pack.git' },
  })
  await writeFile(join(project, 'LICENSE'), 'MIT\n')
  await writeFile(join(project, 'dist/effects.js.map'), 'author source')
  await writeFile(join(project, 'dist/test.config.json'), 'local configuration')
  await writeFile(join(project, 'package.json'), JSON.stringify(source))
  delete source.engines
  await writeFile(join(project, 'package.json'), JSON.stringify(source))
  await assert.rejects(packBuiltProject(project, { cache }), /engines.arcadia/)
  await assert.rejects(packBuiltProject(project, { cache, release: true }), /engines.arcadia/)
  source.engines = compatibleEngines
  await writeFile(join(project, 'package.json'), JSON.stringify(source))
  await writeFile(join(project, WORKSHOP_COVER_FILE), workshopCover)
  const packed = await packBuiltProject(project, { cache, release: true })
  assert.deepEqual(packed.files.map(file => file.path).sort(), [
    'LICENSE',
    'dist/arcadia-effects.json',
    'dist/content.json',
    'package.json',
    WORKSHOP_COVER_THUMB_FILE,
    WORKSHOP_COVER_FILE,
  ])
  const archive = join(project, packed.filename)
  const entry = `package/${WORKSHOP_COVER_FILE}`
  const thumbnail = await createWorkshopCoverThumbnail(workshopCover)
  assert.deepEqual(
    (await exec('tar', ['-xOf', archive, `package/${WORKSHOP_COVER_THUMB_FILE}`], { encoding: 'buffer' })).stdout,
    thumbnail,
  )
  assert.deepEqual((await exec('tar', ['-xOf', archive, entry], { encoding: 'buffer' })).stdout, workshopCover)
  const git = (...args) => exec('git', args, { cwd: project, encoding: 'buffer' })
  await git('init', '--initial-branch=main')
  await git('add', 'package.json', WORKSHOP_COVER_FILE)
  await git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-m', 'Source')
  await git('config', 'user.name', 'Test')
  await git('config', 'user.email', 'test@example.org')
  const unpacked = join(cache, 'unpacked')
  await mkdir(unpacked)
  await extract({ file: archive, cwd: unpacked })
  await writeFile(join(unpacked, entry), invalidWorkshopCover)
  const invalidArchive = join(cache, 'invalid.tgz')
  await create({ file: invalidArchive, cwd: unpacked, gzip: true }, ['package'])
  await assert.rejects(commitGitRelease(project, invalidArchive), { code: 'WORKSHOP_COVER_INVALID' })
  await rm(join(unpacked, entry))
  await create({ file: invalidArchive, cwd: unpacked, gzip: true }, ['package'])
  await assert.rejects(commitGitRelease(project, invalidArchive), /requires workshop-cover\.png/)
  await writeFile(join(unpacked, entry), workshopCover)
  await writeFile(join(unpacked, 'package', WORKSHOP_COVER_THUMB_FILE), invalidWorkshopCover)
  await create({ file: invalidArchive, cwd: unpacked, gzip: true }, ['package'])
  await assert.rejects(commitGitRelease(project, invalidArchive), { code: 'WORKSHOP_COVER_INVALID' })
  const unrelatedThumbnail = await createWorkshopCoverThumbnail(unrelatedWorkshopCover)
  assert.deepEqual(unrelatedThumbnail.subarray(16, 24), thumbnail.subarray(16, 24))
  assert.notDeepEqual(unrelatedThumbnail, thumbnail)
  await writeFile(join(unpacked, 'package', WORKSHOP_COVER_THUMB_FILE), unrelatedThumbnail)
  await create({ file: invalidArchive, cwd: unpacked, gzip: true }, ['package'])
  await assert.rejects(commitGitRelease(project, invalidArchive), /does not match the thumbnail generated/)
  const gitRelease = await commitGitRelease(project, archive)
  assert.deepEqual((await git('show', `${gitRelease.tag}:${WORKSHOP_COVER_FILE}`)).stdout, workshopCover)
  assert.deepEqual((await git('show', `${gitRelease.tag}:${WORKSHOP_COVER_THUMB_FILE}`)).stdout, thumbnail)
  const published = JSON.parse((await exec('tar', ['-xOf', archive, 'package/package.json'])).stdout)
  assert.deepEqual(published.repository, { type: 'git', url: 'git+https://github.com/example/pack.git' })
  for (const field of ['private', 'scripts', 'devDependencies']) assert.equal(published[field], undefined)
  await rm(join(unpacked, 'package', WORKSHOP_COVER_THUMB_FILE))
  await writeFile(
    join(unpacked, 'package', 'package.json'),
    JSON.stringify({
      ...published,
      version: '1.0.1',
      files: published.files.filter(file => file !== WORKSHOP_COVER_THUMB_FILE),
    }),
  )
  await create({ file: invalidArchive, cwd: unpacked, gzip: true }, ['package'])
  const legacy = await commitGitRelease(project, invalidArchive)
  assert.deepEqual((await git('show', `${legacy.tag}:${WORKSHOP_COVER_FILE}`)).stdout, workshopCover)
  await assert.rejects(git('show', `${legacy.tag}:${WORKSHOP_COVER_THUMB_FILE}`))
  const original = await readFile(join(project, packed.filename))
  assert.deepEqual(JSON.parse(await readFile(join(project, 'package.json'), 'utf8')), source)
  source.engines = { arcadia: '<1' }
  await writeFile(join(project, 'package.json'), JSON.stringify(source))
  await assert.rejects(packBuiltProject(project, { cache, release: true }), /ARCADIA_VERSION_INCOMPATIBLE/)
  assert.deepEqual(await readFile(join(project, packed.filename)), original)
})

test('release integrity is independent of the platform npm compressor', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-release-gzip-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const payload = Buffer.from('Arcadia package tar entry'.repeat(4096))
  const fast = join(root, 'fast.tgz'),
    compact = join(root, 'compact.tgz')
  await writeFile(fast, gzipSync(payload, { level: 1 }))
  await writeFile(compact, gzipSync(payload, { level: 9 }))
  assert.notDeepEqual(await readFile(fast), await readFile(compact))
  assert.deepEqual(await normalizeReleaseArchive(fast), await normalizeReleaseArchive(compact))
  assert.deepEqual(await readFile(fast), await readFile(compact))
  assert.deepEqual(gunzipSync(await readFile(fast)), payload)
})

test('uses one resource declaration and one archived file for default and alternate appearances', async t => {
  const { project, original, cache, root } = await fixture(t, { files: ['dist', 'assets'] })
  const manifest = JSON.parse(original)
  manifest.arcadia.presentation = 'dist/presentation.json'
  manifest.arcadiaSkins = 'skins.json'
  manifest.license = 'MIT'
  await writeFile(join(project, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(project, 'LICENSE'), 'MIT')
  for (const dir of ['data/presentations', 'data/resources', 'data/species', 'assets'])
    await mkdir(join(project, dir), { recursive: true })
  await writeFile(
    join(project, 'assets/icon.png'),
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/q842AAAAAElFTkSuQmCC',
      'base64',
    ),
  )
  await writeFile(
    join(project, 'data/resources/art.yaml'),
    '- {id: shared, kind: image, source: assets/icon.png, tags: [test]}\n- {id: exclusive, kind: audio, source: https://example.org/cry.ogg}\n- {id: other, kind: image, source: https://example.org/other.png}\n',
  )
  await writeFile(
    join(project, 'data/species/pet.json'),
    JSON.stringify({
      id: 'pet',
      num: 1,
      element: 'Normal',
      baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
      genderRatio: null,
      heightRange: [1, 2],
      weightRange: [1, 2],
      ability: [],
      emblem: [],
      learnable_skills: [],
    }),
  )
  await writeFile(
    join(project, 'data/presentations/pet.json'),
    JSON.stringify({ id: 'default', target: { kind: 'species', id: 'pet' }, icon: 'shared' }),
  )
  await mkdir(join(project, 'data/skins'))
  await writeFile(
    join(project, 'data/skins/day.yaml'),
    '- {id: day, name: 昼, species: prebuilt-pack:pet, portrait: shared, forms: {prebuilt-pack:active: {cry: exclusive}}}\n',
  )
  await writeFile(
    join(project, 'data/skins/night.yaml'),
    'id: night\nname: 夜\nspecies: prebuilt-pack:pet\nicon: shared\n',
  )
  await exec(process.execPath, [fileURLToPath(new URL('../src/build-content.ts', import.meta.url))], { cwd: project })
  const normal = JSON.parse(await readFile(join(project, 'dist/presentation.json'), 'utf8'))
  assert.deepEqual(
    normal.resources.map(row => row.id),
    ['other', 'shared'],
  )
  const packed = await packBuiltProject(project, { cache, release: true })
  assert.equal(packed.files.filter(row => row.path === 'assets/icon.png').length, 1)
  await extract({ cwd: root, file: join(project, packed.filename) })
  const read = async name => JSON.parse(await readFile(join(root, 'package', name), 'utf8'))
  for (const [directory, published] of [
    [project, false],
    [join(root, 'package'), true],
  ]) {
    const workspace = await AuthorWorkspace.open(directory, { watch: false, published })
    try {
      const snapshot = await workspace.snapshot()
      const refs = id =>
        snapshot.assets
          .find(asset => asset.id === id)
          .references.map(ref => ref.kind)
          .sort()
      assert.deepEqual(refs('shared'), ['skins', 'skins', 'species'])
      assert.deepEqual(refs('exclusive'), ['skins'])
    } finally {
      await workspace.close()
    }
  }
  const release = await read('package.json')
  const declaration = workshopDeclaration(release, { id: 'test.mixed', npm: true })
  assert.equal(declaration.kind, 'package')
  checkReleaseManifest(declaration, release.version, release)
  assert.equal(release.arcadia.effectArtifact, 'dist/arcadia-effects.json')
  const skins = await read('skins.json')
  assert.deepEqual(
    skins.skins.map(row => row.id),
    ['day', 'night'],
  )
  assert.deepEqual(skins.resources.map(row => row.id).sort(), ['exclusive', 'shared'])
  assert.deepEqual(
    skins.resources.find(row => row.id === 'shared'),
    normal.resources.find(row => row.id === 'shared'),
  )
})
