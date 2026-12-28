// Smoke-test the default entrypoint twice, with no host ports or production volumes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { environmentPaths, environmentSummaryMediaType } from '../packages/protocol/src/environment-http.ts'
import { PROTOCOL_VERSION } from '../packages/protocol/src/version.ts'

const image = process.argv[2]
assert(image && !image.startsWith('-'), 'Usage: node scripts/verify-docker-image.mjs LOCAL_IMAGE')
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe', timeout: 120_000 }).trim()
const id = docker('image', 'inspect', '--format', '{{.Id}}', image)
const serverId = 'test-' + randomUUID()
const volume = docker('volume', 'create')
const run = (...args) =>
  docker(
    'run',
    '--network=none',
    '--pull=never',
    '-v',
    volume + ':/app/state',
    '-e',
    'ARCADIA_BASE_PACK_AUTO_UPDATE=0',
    '-e',
    'ARCADIA_OFFLINE_CONTENT=1',
    '-e',
    'SERVER_ID=' + serverId,
    ...args,
  )

async function start() {
  const container = run('-d', id)
  const exec = (...args) => docker('exec', container, ...args)
  const url = 'http://127.0.0.1:8102'
  const get = (path, ...args) => exec('curl', '-fsS', '--max-time', '30', ...args, url + path)
  try {
    assert.notEqual(exec('id', '-u'), '0')
    const health = JSON.parse(get('/health', '--retry', '80', '--retry-connrefused', '--retry-delay', '1'))
    assert.equal(health.status, 'ok')
    const { protocolVersion, environments } = JSON.parse(
      get(environmentPaths.catalogWithDoubles, '-H', 'Accept: ' + environmentSummaryMediaType),
    )
    assert.equal(protocolVersion, PROTOCOL_VERSION)
    assert.ok(environments.length && environments.some(item => item.isDefault))
    const index = get('/')
    assert.match(index, /<script/)
    for (const route of ['/profile', '/expedition', '/environments/source/test']) assert.equal(get(route), index)
    assert.ok(JSON.parse(get('/licenses/web.json')).packages.length)
    for (const route of ['/assets/missing.js', '/scripts/stage-paired-website.mjs']) {
      assert.equal(exec('curl', '-sS', '-o', '/dev/null', '-w', '%{http_code}', url + route), '404')
    }
    const identity = exec('sha256sum', '/app/state/identity.json')
    docker('stop', '--time', '15', container)
    assert.equal(docker('inspect', '--format', '{{.State.ExitCode}}', container), '0')
    // The public selection id belongs to this runtime instance. The logical
    // binding and its portable environment version must survive the restart.
    const bindings = environments
      .map(({ environmentId, environmentVersion, isDefault }) => {
        assert.ok(environmentId && environmentVersion)
        return [environmentId, environmentVersion, Boolean(isDefault)]
      })
      .sort(([a], [b]) => a.localeCompare(b))
    assert.deepEqual(
      bindings.map(([name]) => name),
      ['builtin-server', 'random-battle', 'training-120'],
    )
    return { identity, bindings, instances: environments.map(item => item.id) }
  } catch (error) {
    console.error(docker('logs', '--tail', '30', container))
    throw error
  } finally {
    docker('rm', '-f', container)
  }
}

try {
  const status = () => JSON.parse(run('--rm', id, 'node', 'dist/cli.js', 'server', 'db', 'status'))
  assert.deepEqual(status(), { driver: 'sqlite', status: 'empty' })
  const initial = await start()
  const expected = { driver: 'sqlite', status: 'ready', serverId }
  assert.deepEqual(status(), expected)
  const restarted = await start()
  assert.equal(restarted.identity, initial.identity)
  assert.deepEqual(restarted.bindings, initial.bindings)
  assert.ok(restarted.instances.every(id => !initial.instances.includes(id)))
  assert.deepEqual(status(), expected)
  console.log(
    'Verified two offline starts with persistent identity, SQLite and',
    initial.bindings.length,
    'environments',
  )
} finally {
  docker('volume', 'rm', volume)
}
