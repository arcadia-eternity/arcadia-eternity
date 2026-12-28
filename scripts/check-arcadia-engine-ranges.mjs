import assert from 'node:assert/strict'
import { sdkPackages } from './release-batch.mjs'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  baseVersion,
  bundledSources,
  assertOfficialContentPackage,
  officialContentDirectories,
  officialContentTag,
} from './stage-released-base.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const requireFromSdk = createRequire(new URL('../packages/content-dev/package.json', import.meta.url))
const loaderManifest = 'packages/pack-loader/package.json'
const releaseManifest = '.release-please-manifest.json'
const baseDirectory = 'packs/base'
const baseManifest = `${baseDirectory}/package.json`
const slowManifest = 'examples/ugc/slow/package.json'

// The pinned base can require a newer runtime than the recipe itself.
export function environmentEngineRange(recipe, base) {
  const semver = requireFromSdk('semver')
  if (semver.subset(base, recipe)) return base
  if (semver.subset(recipe, base)) return recipe
  // Expand hyphen ranges before combining the alternatives from both manifests.
  const alternatives = range => new semver.Range(range).set.map(comparators => comparators.join(' '))
  const bases = alternatives(base)
  return alternatives(recipe)
    .flatMap(a => bases.map(b => `${a} ${b}`))
    .join(' || ')
}

export function assertArcadiaEngineRange(version, range, source) {
  // The publish job installs only the dependencies needed to upload verified archives.
  const semver = requireFromSdk('semver')
  assert.ok(semver.valid(version), `${loaderManifest}: declare a valid arcadiaEngineVersion`)
  assert.ok(
    typeof range === 'string' && range.trim() && range.length <= 256 && semver.validRange(range),
    `${source}: declare a valid engines.arcadia range`,
  )
  assert.ok(semver.satisfies(version, range), `${source} requires Arcadia ${range}, content engine is ${version}`)
}

function readGitJson(directory, source) {
  try {
    return JSON.parse(
      execFileSync('git', ['show', '--end-of-options', source], { cwd: directory, encoding: 'utf8', stdio: 'pipe' }),
    )
  } catch (cause) {
    throw new Error(`Cannot read ${source} from Git`, { cause })
  }
}

async function checkRanges(directory, baseCommit) {
  const readJson = async file => JSON.parse(await readFile(resolve(directory, file), 'utf8'))
  const { version: clientVersion } = await readJson('package.json')
  assert.ok(requireFromSdk('semver').valid(clientVersion), 'package.json: declare a valid Arcadia client version')
  const { arcadiaEngineVersion: version } = await readJson(loaderManifest)
  const base = await readJson(baseManifest)
  const slow = await readJson(slowManifest)
  for (const [source, range] of [
    [baseManifest, base.engines?.arcadia],
    [slowManifest, slow.engines?.arcadia],
  ]) {
    assertArcadiaEngineRange(version, range, source)
    console.log(`${source}: Arcadia ${version} satisfies ${range}`)
  }

  if (baseCommit === undefined) return
  const published = readGitJson(directory, `${baseCommit}:${releaseManifest}`)
  const candidate = await readJson(releaseManifest)
  if (candidate['packs/base']) {
    assert.equal(clientVersion, candidate['.'], 'Client version disagrees with manifest')
    for (const path of sdkPackages) {
      const file = 'packages/' + path + '/package.json'
      assert.equal((await readJson(file)).version, candidate.packages, file + ': SDK version mismatch')
    }
    const candidates = {}
    for (const path of officialContentDirectories()) {
      const file = path + '/package.json'
      const pkg = await readJson(file)
      assertOfficialContentPackage(pkg, path, candidate[path], file)
      assertArcadiaEngineRange(version, pkg.engines?.arcadia, file)
      if (published[path] !== undefined && candidate[path] !== published[path]) {
        const ref = 'refs/tags/' + pkg.name.split('/')[1] + '-v' + candidate[path]
        assert.equal(
          execFileSync('git', ['for-each-ref', '--format=%(refname)', ref], {
            cwd: directory,
            encoding: 'utf8',
          }).trim(),
          '',
          'Release tag already exists: ' + ref,
        )
        candidates[ref.slice('refs/tags/'.length)] = pkg
        if (path !== baseDirectory) {
          const source = 'refs/tags/' + officialContentTag(baseVersion(pkg)) + ':' + baseManifest
          const pin = candidates[officialContentTag(baseVersion(pkg))] ?? readGitJson(directory, source)
          assertOfficialContentPackage(pin, baseDirectory, baseVersion(pkg), source)
          assertArcadiaEngineRange(version, pin.engines?.arcadia, source)
        }
      }
    }
    for (const { manifest, ref } of bundledSources(
      await readJson('packs/bundled-releases.json'),
      directory,
      candidates,
    ))
      assertArcadiaEngineRange(version, manifest.engines?.arcadia, ref)
    return
  }
  const contentChanged = candidate.packs !== published.packs
  if (!contentChanged && candidate['.'] === published['.']) return

  assert.ok(
    clientVersion === candidate['.'],
    `package.json version ${clientVersion} must match ${releaseManifest} version ${candidate['.']}`,
  )
  const tag = officialContentTag(candidate.packs)
  const ref = `refs/tags/${tag}`
  if (contentChanged) {
    const refs = execFileSync('git', ['for-each-ref', '--format=%(refname)', ref], { cwd: directory, encoding: 'utf8' })
    assert.ok(
      !refs.split('\n').includes(ref),
      `${releaseManifest} proposes content version ${candidate.packs}, but ${ref} already exists`,
    )
  }
  const source = contentChanged ? baseManifest : `${ref}:${baseManifest}`
  const selected = contentChanged ? base : readGitJson(directory, source)
  assertOfficialContentPackage(selected, baseDirectory, candidate.packs, source)
  assertArcadiaEngineRange(version, selected.engines?.arcadia, source)
  for (const presetDirectory of officialContentDirectories(contentChanged ? undefined : ref, directory).slice(1)) {
    const path = `${presetDirectory}/package.json`
    const source = contentChanged ? path : `${ref}:${path}`
    const preset = contentChanged ? await readJson(path) : readGitJson(directory, source)
    assertOfficialContentPackage(preset, presetDirectory, candidate.packs, source)
    assertArcadiaEngineRange(version, preset.engines?.arcadia, source)
  }
  const range = selected.engines?.arcadia
  console.log(`Production base ${tag}: Arcadia ${version} satisfies ${range}`)
}

if (import.meta.main) {
  const [, , path, baseCommit] = process.argv
  try {
    await checkRanges(resolve(path ?? root), baseCommit)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
