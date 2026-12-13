// A client release commit can already contain edits waiting for the next data release PR.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function officialContentDirectories(ref, cwd) {
  const directories = ['packs/base', 'packs/environment-default', 'packs/environment-training-120']
  const random = 'packs/environment-random-battle'
  if (!ref || execFileSync('git', ['ls-tree', '--name-only', ref, '--', random], { cwd, encoding: 'utf8' }).trim())
    directories.push(random)
  return directories
}

export function officialContentTag(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version))
    throw new Error('Invalid released official content version')
  return 'data-pack-base-v' + version
}

export function assertOfficialContentPackage(pkg, directory, version, source) {
  const name = directory === 'packs/base' ? 'data-pack-base' : directory.slice('packs/'.length)
  if (pkg?.name !== '@arcadia-eternity/' + name || pkg.version !== version)
    throw new Error(`${source} must declare @arcadia-eternity/${name}@${version}`)
}

function applyClientBuildTools(base) {
  const manifest = 'packs/base/package.json'
  const client = JSON.parse(execFileSync('git', ['show', 'HEAD:' + manifest], { encoding: 'utf8' }))
  const configs = execFileSync(
    'git',
    ['ls-tree', '--name-only', 'HEAD', '--', 'packs/base/rolldown.config.js', 'packs/base/tsconfig.json'],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter(Boolean)
  if (configs.length) execFileSync('git', ['restore', '--source=HEAD', '--worktree', '--', ...configs])
  const scripts = { ...base.scripts }
  for (const name of ['build:types', 'watch:types', 'typecheck']) {
    if (scripts[name] && client.scripts?.[name]) scripts[name] = client.scripts[name]
  }
  if (JSON.stringify(scripts) !== JSON.stringify(base.scripts ?? {}))
    writeFileSync(manifest, JSON.stringify({ ...base, scripts }, null, 2) + '\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { packs: version } = JSON.parse(readFileSync('.release-please-manifest.json', 'utf8'))
  const tag = officialContentTag(version)
  const ref = 'refs/tags/' + tag
  const base = JSON.parse(execFileSync('git', ['show', ref + ':packs/base/package.json'], { encoding: 'utf8' }))
  assertOfficialContentPackage(base, 'packs/base', version, ref)
  const directories = officialContentDirectories(ref)
  for (const directory of directories.slice(1)) {
    const path = directory + '/package.json'
    const source = ref + ':' + path
    const pkg = JSON.parse(execFileSync('git', ['show', source], { encoding: 'utf8' }))
    assertOfficialContentPackage(pkg, directory, version, source)
  }
  const tracked = execFileSync('git', ['ls-files', '--', 'packs/environment-random-battle'], { encoding: 'utf8' })
  execFileSync(
    'git',
    ['restore', '--source=' + ref, '--worktree', '--', ...(tracked ? officialContentDirectories() : directories)],
    {
      stdio: 'inherit',
    },
  )
  applyClientBuildTools(base)
  console.log('Bundling official content from ' + tag)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, 'Bundled official content: `' + tag + '`\n')
}
