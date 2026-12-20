import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertOfficialContentPackage, officialContentDirectories, officialContentTag } from './stage-released-base.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const requireFromSdk = createRequire(new URL('../packages/content-dev/package.json', import.meta.url))
const loaderManifest = 'packages/pack-loader/package.json'
const releaseManifest = '.release-please-manifest.json'
const baseDirectory = 'packs/base'
const baseManifest = `${baseDirectory}/package.json`
const slowManifest = 'examples/ugc/slow/package.json'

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
