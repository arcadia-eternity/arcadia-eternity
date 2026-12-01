import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const requireFromSdk = createRequire(new URL('../packages/content-dev/package.json', import.meta.url))
const contentManifests = ['packs/base/package.json', 'examples/ugc/slow/package.json']

export function assertArcadiaEngineRange(version, range, source) {
  // The publish job installs only the dependencies needed to upload verified archives.
  const semver = requireFromSdk('semver')
  assert.ok(semver.valid(version), 'package.json: declare a valid Arcadia client version')
  assert.ok(
    typeof range === 'string' && range.trim() && range.length <= 256 && semver.validRange(range),
    `${source}: declare a valid engines.arcadia range`,
  )
  assert.ok(semver.satisfies(version, range), `${source} requires Arcadia ${range}, release client is ${version}`)
}

if (import.meta.main) {
  const directory = resolve(process.argv[2] ?? root)
  try {
    const { version } = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'))
    for (const path of contentManifests) {
      const { engines } = JSON.parse(await readFile(resolve(directory, path), 'utf8'))
      assertArcadiaEngineRange(version, engines?.arcadia, path)
      console.log(`${path}: Arcadia ${version} satisfies ${engines.arcadia}`)
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
