import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { stageDockerWorkspaces } from './stage-docker-workspaces.mjs'

test('server workspaces use production links, built package files and dynamically read environment recipes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-server-stage-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const build = join(root, 'build')
  const installed = join(root, 'deps')
  const target = join(root, 'app')
  for (const [name, data] of Object.entries({
    'package.json': '{}',
    LICENSE: 'notice',
    'packages/server/package.json': '{}',
    'packages/server/dist/index.js': 'export const ready = true',
    'packages/server/node_modules/driver/index.js': 'dev-only',
    'packages/web-ui/dist/index.html': 'duplicate',
    'packs/base/package.json': JSON.stringify({
      files: ['dist/**/*', '!dist/**/*.d.ts.map', 'assets/**/*', 'skins.json'],
    }),
    'packs/base/dist/catalog.json': '{}',
    'packs/base/dist/content.d.ts.map': 'debug',
    'packs/base/assets/pet.webp': 'pet',
    'packs/base/skins.json': 'skins',
    'packs/environment-default/package.json': 'recipe',
    'packs/environment-default/node_modules/extension/package.json': 'build-only',
  })) {
    await mkdir(dirname(join(build, name)), { recursive: true })
    await writeFile(join(build, name), data)
  }
  await mkdir(join(installed, 'packages/server/node_modules'), { recursive: true })
  await symlink('../../../node_modules/driver', join(installed, 'packages/server/node_modules/driver'), 'dir')
  const selected = ['', 'packages/server', 'packs/base'].map(directory => ({ path: join(installed, directory) }))
  await stageDockerWorkspaces(build, installed, target, selected)
  // Docker copies the virtual store independently. Resolve through the relocated link.
  await mkdir(join(target, 'node_modules/driver'), { recursive: true })
  await writeFile(join(target, 'node_modules/driver/index.js'), 'production')
  const load = name => readFile(join(target, name), 'utf8')
  assert.equal(await load('packages/server/node_modules/driver/index.js'), 'production')
  assert.equal(await load('packages/server/dist/index.js'), 'export const ready = true')
  assert.equal(await load('packs/base/skins.json'), 'skins')
  assert.equal(await load('packs/base/assets/pet.webp'), 'pet')
  assert.equal(await load('packs/base/dist/catalog.json'), '{}')
  assert.equal(await load('packs/environment-default/package.json'), 'recipe')
  for (const entry of ['packages/web-ui', 'packs/base/dist/content.d.ts.map', 'packs/environment-default/node_modules'])
    await assert.rejects(realpath(join(target, entry)), { code: 'ENOENT' })
})
