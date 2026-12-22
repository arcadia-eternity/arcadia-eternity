// Prepare a reviewable source change. Only the environment release workflow publishes it.
import { baseName, baseVersion, communityDependencies, officialContentDirectories } from './stage-released-base.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const loaderRequire = createRequire(new URL('../packages/pack-loader/package.json', import.meta.url))
const semver = loaderRequire('semver')
const { arcadiaEngineVersion } = loaderRequire('./package.json')
const environment = process.argv[2]
assert.ok(
  officialContentDirectories()
    .slice(1)
    .includes('packs/' + environment),
)
const file = 'packs/' + environment + '/package.json'
const manifest = JSON.parse(await readFile(file, 'utf8'))
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()
for (const [name, current] of Object.entries(communityDependencies(manifest))) {
  const namespace = name.split('/')[1]
  assert.match(namespace, /^[a-z0-9-]+-community$/)
  assert.equal(name, '@arcadia-eternity/' + namespace)
  const response = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name) + '/latest', {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  assert.ok(response.ok, name + ' registry error ' + response.status)
  const pkg = await response.json()
  assert.equal(pkg.name, name)
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  if (
    pkg.deprecated ||
    !semver.gt(pkg.version, current) ||
    !semver.satisfies(arcadiaEngineVersion, pkg.engines?.arcadia) ||
    !semver.satisfies(baseVersion(manifest), pkg.dependencies?.[baseName])
  )
    continue
  const repo = 'arcadia-eternity/' + namespace + '-pack'
  const tag = 'v' + pkg.version
  const filename = namespace + '-' + pkg.version + '.tgz'
  assert.equal(pkg.dist.tarball, 'https://registry.npmjs.org/' + name + '/-/' + filename)
  const commit = gh('api', 'repos/' + repo + '/commits/' + tag, '--jq', '.sha')
  assert.match(commit, /^[a-f0-9]{40}$/)
  const digest = gh('release', 'download', tag, '-R', repo, '-p', 'SHA512SUMS', '-O', '-').split(/\s+/)
  assert.equal(digest.length, 2)
  assert.match(digest[0], /^[a-f0-9]{128}$/)
  assert.equal(digest[1], 'arcadia-eternity-' + filename)
  assert.equal(pkg.dist.integrity, 'sha512-' + Buffer.from(digest[0], 'hex').toString('base64'))
  console.log(name, current, '->', pkg.version, commit)
  manifest.dependencies[name] = pkg.version
}
await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
