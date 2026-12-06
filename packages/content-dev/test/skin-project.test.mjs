import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { SkinReleaseSchema, defineSkinPackage } from '@arcadia-eternity/content-sdk'
import { validateSkinRelease, buildSkinProject, readSkinSource, saveSkinSource } from '../src/skin-project.ts'
import { packBuiltProject, packEnvironmentProject } from '../src/pack-project.ts'
import { acquireAuthorEnvironment } from '../src/author-environment-source.ts'
import { workshopDeclaration } from '../src/workshop-author.ts'
import { checkReleaseManifest, workshopDeclarationFile } from '../src/workshop-registry.ts'

test('author and declare a portable cross-package skin, without preparing an environment', async t => {
  const parent = await mkdtemp(join(tmpdir(), 'arcadia-skin-'))
  t.after(() => rm(parent, { recursive: true, force: true }))
  const root = join(parent, 'skins')
  const cli = op =>
    promisify(execFile)(process.execPath, [
      fileURLToPath(new URL('../bin/arcadia-content.mjs', import.meta.url)),
      'skin',
      op,
      root,
    ])
  await cli('init')
  const { source, revision } = await readSkinSource(root)
  const file = 'assets/test.png'
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/q842AAAAAElFTkSuQmCC',
    'base64',
  )
  await writeFile(join(root, file), bytes)
  const definitions = join(root, 'data/resources/art.yaml')
  await writeFile(definitions, 'id: art\nsource: assets/test.png\nkind: image\n')
  source.skins.push({
    id: 'second',
    name: '春',
    species: 'other:pet',
    icon: 'art',
    battle: { renderer: 'image', source: 'art' },
  })
  const writes = await Promise.allSettled([
    saveSkinSource(root, source, revision),
    saveSkinSource(root, source, revision),
  ])
  assert.equal(writes.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(writes.find(result => result.status === 'fulfilled').value, (await readSkinSource(root)).revision)
  await assert.rejects(saveSkinSource(root, source, revision), /changed/)
  await cli('check')
  await cli('build')
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('../bin/arcadia-content.mjs', import.meta.url)), 'pack', '--release'],
    { cwd: root },
  )
  const receipt = JSON.parse(stdout.split('ARCADIA_RESULT=')[1])
  assert.equal(receipt.verifiedRelease, true)
  assert.deepEqual(receipt.files.sort(), ['assets/test.png', 'package.json', 'skins.json'])
  const result = SkinReleaseSchema.parse(JSON.parse(await readFile(join(root, 'skins.json'), 'utf8')))
  assert.deepEqual(result.resources, [
    {
      id: 'art',
      kind: 'file',
      source: file,
      bytes: bytes.length,
      mime: 'image/png',
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  ])
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const archive = new Map([['package/skins.json', Buffer.from(JSON.stringify(result))]])
  await assert.rejects(validateSkinRelease(archive, { ...manifest, license: 'MIT-0' }), /package.json/)
  await assert.rejects(validateSkinRelease(archive, manifest, { name: 'other' }), /名称或版本/)
  await assert.rejects(validateSkinRelease(archive, manifest), /Missing skin asset/)
  archive.set('package/' + file, Buffer.alloc(bytes.length))
  await assert.rejects(validateSkinRelease(archive, manifest), /校验失败/)
  assert.deepEqual(result.skins, source.skins)
  assert.deepEqual(defineSkinPackage(source), source)
  assert.throws(() => defineSkinPackage({ ...source, skins: [{ ...result.skins[0], level: 99 }] }))
  const latest = await readSkinSource(root)
  await assert.rejects(
    saveSkinSource(root, { skins: [{ ...source.skins[0], icon: 'missing' }] }, latest.revision),
    /missing/,
  )
  await assert.rejects(saveSkinSource(root, { skins: [{ ...source.skins[0], cry: 'art' }] }, latest.revision), /audio/)
  assert.equal((await readSkinSource(root)).revision, latest.revision)
  const project = workshopDeclaration(manifest, { id: 'demo.skin', npm: true })
  assert.equal(workshopDeclarationFile(project), 'projects/skins/demo.skin.json')
  checkReleaseManifest(project, manifest.version, manifest)
  assert.throws(() => checkReleaseManifest(project, manifest.version, { ...manifest, arcadia: {} }))
  await rm(join(root, file))
  await symlink(join(root, 'package.json'), join(root, file))
  await assert.rejects(buildSkinProject(root, false), /symbolic links/)
})

test('skin MCP exposes build and revisioned edits only to a writable project', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'skin-mcp-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'demo')
  await promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('../bin/arcadia-content.mjs', import.meta.url)),
    'skin',
    'init',
    root,
  ])
  for (const readOnly of [true, false]) {
    const client = new Client({ name: 'skin-author', version: '1' })
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [
          fileURLToPath(new URL('../bin/arcadia-content-mcp.mjs', import.meta.url)),
          root,
          '--skins',
          ...(readOnly ? ['--read-only'] : []),
        ],
      }),
    )
    try {
      const tools = (await client.listTools()).tools.map(tool => tool.name)
      assert.equal(tools.includes('skin_save'), !readOnly)
      assert.equal(tools.includes('resource_save'), !readOnly)
      assert.equal(tools.includes('skin_build'), !readOnly)
      const call = async (name, args = {}) => {
        const response = await client.callTool({ name, arguments: args })
        assert.notEqual(response.isError, true, JSON.stringify(response))
        return JSON.parse(response.content[0].text)
      }
      const doc = await call('skin_read')
      assert.equal((await call('skin_check')).skins.length, 1)
      if (!readOnly) {
        const record = { id: 'art', kind: 'image', source: 'https://example.org/art.png' }
        await call('resource_save', { file: 'data/resources/art.yaml', expectedVersion: null, record })
        const [asset] = (await call('skin_read')).resources
        assert.deepEqual(asset.record, record)
        await call('resource_save', {
          file: asset.file,
          index: asset.index,
          expectedVersion: asset.version,
          record: { ...record, name: '春' },
        })
        doc.source.skins[0].icon = record.id
        doc.source.skins[0].scale = 1.8
        await call('skin_save', doc)
        assert.equal((await call('skin_build')).skins[0].scale, 1.8)
        assert.equal((await call('skin_declare', { id: 'test.demoskin', title: '示例' })).kind, 'skin')
      }
    } finally {
      await client.close()
    }
  }
})

test('recipe skins and optional archives survive authoring and stay outside the battle graph', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-recipe-skins-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const recipe = join(root, 'recipe')
  const guest = join(root, 'guest')
  const skin = { id: 'summer', name: '夏', species: 'demo:bud', scale: 1.1 }
  const metadata = { version: '1.0.0', license: 'MIT', arcadiaSkins: 'skins.json' }
  await mkdir(guest)
  await writeFile(join(guest, 'package.json'), JSON.stringify({ ...metadata, name: 'guest' }))
  await writeFile(join(guest, 'skins.source.json'), JSON.stringify({ skins: [skin] }))
  const archive = await packBuiltProject(guest, { release: true })
  await mkdir(join(recipe, 'candidates'), { recursive: true })
  await writeFile(join(recipe, 'candidates/guest.tgz'), await readFile(join(guest, archive.filename)))
  const manifest = {
    ...metadata,
    name: '@sample/cup',
    dependencies: {},
    arcadiaEnvironment: {
      schemaVersion: 2,
      id: 'cup',
      name: 'Cup',
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    },
    arcadiaSkinDependencies: { guest: 'file:candidates/guest.tgz', missing: '1.0.0' },
  }
  await writeFile(join(recipe, 'package.json'), JSON.stringify(manifest))
  await mkdir(join(recipe, 'data/resources'), { recursive: true })
  await writeFile(
    join(recipe, 'data/resources/images.yaml'),
    'id: art\nkind: image\nsource: https://example.org/art.png\n',
  )
  await writeFile(join(recipe, 'skins.source.json'), JSON.stringify({ skins: [{ ...skin, icon: 'art' }] }))
  const declaration = workshopDeclaration(manifest, { id: 'sample.cup', npm: true })
  assert.equal(declaration.kind, 'environment')
  checkReleaseManifest(declaration, manifest.version, manifest)
  const packed = await packEnvironmentProject(recipe)
  const source = { kind: 'archive', file: join(recipe, packed.filename) }
  const verified = []
  const installed = await acquireAuthorEnvironment(source, join(root, 'installed'), {
    captureSkins: true,
    offline: true,
    cache: join(root, 'cache'),
    verifySkin: (name, version) => verified.push([name, version]),
  })
  assert.deepEqual(installed.document.packages, {})
  const json = async file => JSON.parse(await readFile(join(installed.directory, file), 'utf8'))
  assert.equal((await json('skins/0/skins.json')).resources[0].id, 'art')
  assert.equal((await json('skins/1/skins.json')).name, 'guest')
  assert.deepEqual(verified, [
    ['guest', '1.0.0'],
    ['missing', '1.0.0'],
  ])
  assert.equal((await json('package.json')).arcadiaSkinDependencies, undefined)
  const battleOnly = await acquireAuthorEnvironment(source, join(root, 'battle-only'), { captureSkins: false })
  const battleManifest = JSON.parse(await readFile(join(battleOnly.directory, 'package.json'), 'utf8'))
  assert.equal(battleManifest.arcadiaSkins, undefined)
  assert.equal(battleManifest.arcadiaSkinDependencies, undefined)
  await assert.rejects(readFile(join(battleOnly.directory, 'skins.json')), { code: 'ENOENT' })
  await assert.rejects(readFile(join(battleOnly.directory, 'candidates/guest.tgz')), { code: 'ENOENT' })
  const author = await acquireAuthorEnvironment(source, join(root, 'author'))
  assert.deepEqual(
    (await packEnvironmentProject(author.directory)).files.map(row => row.path),
    packed.files.map(row => row.path),
  )
})
