import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { publishedTags } from './resolve-release-tags.mjs'

const manifestPath = '.release-please-manifest.json'
const contentPackages = [
  ['base', 'data-pack-base'],
  ['environment-default', 'environment-default'],
  ['environment-training-120', 'environment-training-120'],
  ['environment-random-battle', 'environment-random-battle'],
]
const versions = { '.': '4.17.0', packs: '4.14.0' }

test('retries recover the missing paired output and the client stages the tagged content', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'paired-release-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  git('init', '--quiet')
  git('config', 'user.name', 'Release test')
  git('config', 'user.email', 'release@example.test')
  const client = 'arcadia-eternity-v' + versions['.']
  const content = 'data-pack-base-v' + versions.packs
  writeFileSync(join(cwd, manifestPath), JSON.stringify(versions))
  for (const [dir, name] of contentPackages) {
    mkdirSync(join(cwd, 'packs', dir), { recursive: true })
    writeFileSync(
      join(cwd, 'packs', dir, 'package.json'),
      JSON.stringify({
        name: '@arcadia-eternity/' + name,
        version: versions.packs,
      }),
    )
  }
  git('add', '.')
  git('commit', '-qm', 'paired release')
  git('tag', '-am', 'client', client)
  assert.deepEqual(publishedTags(client, '', cwd), { client, content: '' })
  git('tag', content)
  assert.deepEqual(publishedTags('', content, cwd), { client, content })
  assert.deepEqual(publishedTags(client, '', cwd), { client, content })
  for (const [dir] of contentPackages) writeFileSync(join(cwd, 'packs', dir, 'package.json'), '{}')
  execFileSync(process.execPath, [fileURLToPath(new URL('./stage-released-base.mjs', import.meta.url))], { cwd })
  for (const [dir, name] of contentPackages) {
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'packs', dir, 'package.json'))), {
      name: '@arcadia-eternity/' + name,
      version: versions.packs,
    })
  }
  const later = 'arcadia-eternity-v4.17.1'
  git('commit', '--allow-empty', '-qm', 'later client')
  git('tag', later)
  assert.deepEqual(publishedTags(later, '', cwd), { client: later, content: '' })
})

test('staging a legacy host release excludes the newer random environment', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'legacy-content-release-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  git('init', '--quiet')
  git('config', 'user.name', 'Release test')
  git('config', 'user.email', 'release@example.test')
  writeFileSync(join(cwd, manifestPath), JSON.stringify(versions))
  for (const [dir, name] of contentPackages.slice(0, 3)) {
    mkdirSync(join(cwd, 'packs', dir), { recursive: true })
    writeFileSync(
      join(cwd, 'packs', dir, 'package.json'),
      JSON.stringify({ name: '@arcadia-eternity/' + name, version: versions.packs }),
    )
  }
  git('add', '.')
  git('commit', '-qm', 'legacy content')
  git('tag', 'data-pack-base-v' + versions.packs)
  const random = join(cwd, 'packs/environment-random-battle')
  mkdirSync(random)
  writeFileSync(join(random, 'package.json'), '{}')
  git('add', '.')
  execFileSync(process.execPath, [fileURLToPath(new URL('./stage-released-base.mjs', import.meta.url))], { cwd })
  assert.equal(existsSync(join(random, 'package.json')), false)
})

test('tagged content builds with the client toolchain after the compiler and bundler move', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-toolchain-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  git('init', '--quiet')
  git('config', 'user.name', 'Release test')
  git('config', 'user.email', 'release@example.test')
  writeFileSync(join(cwd, manifestPath), JSON.stringify(versions))
  for (const [dir, name] of contentPackages) {
    mkdirSync(join(cwd, 'packs', dir), { recursive: true })
    writeFileSync(
      join(cwd, 'packs', dir, 'package.json'),
      JSON.stringify({
        name: '@arcadia-eternity/' + name,
        version: versions.packs,
      }),
    )
  }
  const base = join(cwd, 'packs/base')
  const manifest = join(base, 'package.json')
  const released = {
    ...JSON.parse(readFileSync(manifest, 'utf8')),
    scripts: { 'build:types': 'pnpm exec tsgo --emitDeclarationOnly', 'build:code': 'rolldown -c' },
  }
  writeFileSync(manifest, JSON.stringify(released))
  writeFileSync(join(base, 'rolldown.config.js'), "import '../../scripts/rollup-external.mjs'")
  writeFileSync(join(base, 'tsconfig.json'), '{}')
  writeFileSync(join(base, 'effects.ts'), 'released')
  git('add', '.')
  git('commit', '-qm', 'content')
  git('tag', 'data-pack-base-v' + versions.packs)

  const scripts = { 'build:types': 'node ../../scripts/tsgo.mjs --emitDeclarationOnly' }
  writeFileSync(manifest, JSON.stringify({ ...released, version: '9.0.0', scripts }))
  writeFileSync(join(base, 'rolldown.config.js'), "import '../../scripts/lib/rolldown.mjs'")
  writeFileSync(join(base, 'tsconfig.json'), '{"extends":"../../tsconfig.lib.json"}')
  writeFileSync(join(base, 'effects.ts'), 'unreleased')
  git('add', '.')
  git('commit', '-qm', 'client')
  execFileSync(process.execPath, [fileURLToPath(new URL('./stage-released-base.mjs', import.meta.url))], { cwd })
  assert.equal(readFileSync(join(base, 'effects.ts'), 'utf8'), 'released')
  assert.equal(readFileSync(join(base, 'rolldown.config.js'), 'utf8'), "import '../../scripts/lib/rolldown.mjs'")
  assert.equal(readFileSync(join(base, 'tsconfig.json'), 'utf8'), '{"extends":"../../tsconfig.lib.json"}')
  assert.deepEqual(JSON.parse(readFileSync(manifest, 'utf8')), {
    ...released,
    scripts: { ...released.scripts, ...scripts },
  })
})

test('client stages independent tags without substituting newer workspace content', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'independent-releases-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  git('init', '--quiet')
  git('config', 'user.name', 'Release test')
  git('config', 'user.email', 'release@example.test')
  const selection = {}
  const expected = {}
  writeFileSync(join(cwd, manifestPath), JSON.stringify({ '.': '9.1.0', packages: '8.2.0', 'packs/base': '7.9.0' }))
  for (const [index, [dir, name]] of contentPackages.entries()) {
    const path = 'packs/' + dir
    mkdirSync(join(cwd, path), { recursive: true })
    const version = '7.' + (4 + index) + '.0'
    const pkg = {
      name: '@arcadia-eternity/' + name,
      version,
      ...(index && { dependencies: { '@arcadia-eternity/data-pack-base': 'workspace:7.4.0' } }),
    }
    const tag = name + '-v' + version
    selection[path] = tag
    expected[path] = pkg
    writeFileSync(join(cwd, path, 'package.json'), JSON.stringify(pkg))
    git('add', '.')
    git('commit', '-qm', tag)
    git('tag', tag)
    writeFileSync(join(cwd, path, 'package.json'), '{}')
  }
  const file = join(cwd, 'packs/bundled-releases.json')
  const stage = () =>
    execFileSync(process.execPath, [fileURLToPath(new URL('./stage-released-base.mjs', import.meta.url))], {
      cwd,
      stdio: 'pipe',
    })
  writeFileSync(file, JSON.stringify({ ...selection, 'packs/base': 'data-pack-base-v7.3.0' }))
  assert.throws(stage)
  writeFileSync(file, JSON.stringify(selection))
  stage()
  for (const [path, pkg] of Object.entries(expected))
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, path, 'package.json'))), pkg)
})
