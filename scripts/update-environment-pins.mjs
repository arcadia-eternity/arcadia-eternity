// Prepare a reviewable source change. Only the environment release workflow publishes it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { canonical } from '@arcadia-eternity/pack-loader/native'
import { npm } from './release-control.mjs'
import { officialContentDirectories } from './stage-released-base.mjs'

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
// Follow the repository's released base, never an unrelated npm latest tag.
const baseName = '@arcadia-eternity/data-pack-base'
const target = JSON.parse(await readFile('packs/base/package.json', 'utf8')).version
if (semver.gt(target, manifest.arcadiaBaseVersion)) {
  const published = await npm(baseName, target)
  if (!published.deprecated && semver.satisfies(arcadiaEngineVersion, published.engines?.arcadia)) {
    const pinned = await Promise.all(manifest.arcadiaApproval.packages.map(pin => npm(pin.name, pin.version)))
    if (pinned.every(pkg => semver.satisfies(target, pkg.dependencies?.[baseName])))
      manifest.arcadiaBaseVersion = target
  }
}
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()
for (const pin of manifest.arcadiaApproval.packages) {
  const { name, namespace } = pin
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
    !semver.gt(pkg.version, pin.version) ||
    !semver.satisfies(arcadiaEngineVersion, pkg.engines?.arcadia) ||
    !semver.satisfies(manifest.arcadiaBaseVersion, pkg.dependencies?.['@arcadia-eternity/data-pack-base'])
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
  Object.assign(pin, { version: pkg.version, commit, resolved: pkg.dist.tarball, integrity: pkg.dist.integrity })
  manifest.arcadiaShippedDependencies[name] = pkg.version
}
const recipe = {
  ...manifest.arcadiaEnvironment,
  packages: { ...manifest.dependencies, ...manifest.arcadiaShippedDependencies },
}
manifest.arcadiaApproval.digest = createHash('sha256').update(canonical(recipe)).digest('hex')
await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
