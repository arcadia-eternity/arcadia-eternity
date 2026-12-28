// Run from /app in the final image with networking turned off.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { glob, readFile, readdir, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readOfficialEnvironments } from '@arcadia-eternity/content-sdk/management-workspace'
import { openStorage } from '@arcadia-eternity/database'
import { canonical } from '@arcadia-eternity/pack-loader/native'
import { withShippedEnvironmentProject } from '@arcadia-eternity/pack-loader/node'
import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { validateWorkspaceProject } from '@arcadia-eternity/server'

// Hoisting can leave dangling aliases for workspaces omitted from production.
const aliases = ['node_modules/@arcadia-eternity/*', 'node_modules/.pnpm/node_modules/@arcadia-eternity/*']
for await (const link of glob(aliases)) await realpath(link)

const sqlite = openStorage({ driver: 'sqlite', filename: ':memory:' })
try {
  await sqlite.migrate()
  assert.deepEqual(await sqlite.list('servers'), [])
} finally {
  await sqlite.close()
}
// Instantiating the pool checks the driver without requiring a live PostgreSQL instance.
await openStorage({ driver: 'postgres', connectionString: 'postgresql://localhost/arcadia' }).close()

const base = dirname(fileURLToPath(import.meta.resolve('@arcadia-eternity/data-pack-base/package.json')))
const { environments } = await readOfficialEnvironments(base, specifier =>
  join(dirname(base), specifier.slice('@arcadia-eternity/'.length)),
)
assert.deepEqual(environments.map(draft => draft.id).sort(), ['builtin-server', 'random-battle', 'training-120'])
// As in the CLI's base validation, prepare each distinct installation once.
for (const [draft, ...additionalRules] of Map.groupBy(environments, item => canonical(item.packages)).values()) {
  await withShippedEnvironmentProject(
    base,
    directory =>
      validateWorkspaceProject({ directory, draft }, { effectPreparation: 'prebuilt-only', additionalRules }),
    draft.packages,
  )
}

const manifest = JSON.parse(await readFile('dist/web/arcadia-web-manifest.json', 'utf8'))
assert.equal(manifest.protocolVersion, PROTOCOL_VERSION)
assert.match(await readFile('dist/web/index.html', 'utf8'), /<script/)
assert.ok(!existsSync('packages/web-ui') && !existsSync('dist/web/scripts'))
const modules = await readdir('node_modules/.pnpm')
assert.deepEqual(
  modules.filter(name => /^(?:element-plus|pixi\.js|@ruffle-rs\+ruffle|vitest)@/.test(name)),
  [],
)
const player = await readdir('dist/web/ruffle')
assert.ok(player.includes('ruffle.js') && player.some(file => file.endsWith('.wasm')))
assert.ok(player.every(file => /\.(js|wasm)$/.test(file)))
for (const name of ['MIT', 'APACHE'])
  assert.ok((await readFile('dist/web/licenses/ruffle-LICENSE_' + name + '.txt')).length)
console.log('Verified offline CLI runtime, bundled environments and paired website')
