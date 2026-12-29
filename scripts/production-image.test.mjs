import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from 'yaml'

const read = file => readFileSync(file, 'utf8')
const workflow = name => parse(read('.github/workflows/' + name))
const build = workflow('build-production-image.yml')
const steps = build.jobs['build-production-image'].steps
const deploy = workflow('deploy-production.yml')
const [cutover, login, promote] = deploy.jobs.deploy.steps
const revision = 'a'.repeat(40)
const digest = 'sha256:' + '2'.repeat(64)
const previous = 'sha256:' + '1'.repeat(64)
const helper = read('ops/production/deploy')
const sha = data => createHash('sha256').update(data).digest('hex')

// Run the actual Bash steps with only the listed executables and local doubles on PATH.
function fixture(t, tools) {
  const cwd = mkdtempSync(join(tmpdir(), 'production-image-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const path = file => join(cwd, file)
  const put = (file, data) => writeFileSync(path(file), data)
  const get = file => read(path(file))
  mkdirSync(path('bin'))
  for (const name of ['jq', ...tools]) {
    const tool = execFileSync('/bin/bash', ['-c', 'type -P "$1"', 'path', name], { encoding: 'utf8' })
    symlinkSync(tool.trim(), path('bin/' + name))
  }
  const env = {
    HOME: cwd,
    TMPDIR: cwd,
    PATH: path('bin'),
    RUNNER_TEMP: cwd,
    GITHUB_OUTPUT: path('output'),
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_CONFIG_NOSYSTEM: '1',
  }
  function run(script, variables, input = '') {
    put('output', '')
    const result = spawnSync('/bin/bash', ['-eo', 'pipefail', '-c', script], {
      cwd,
      env: { ...env, ...variables },
      encoding: 'utf8',
      input,
      timeout: 10000,
    })
    assert.ifError(result.error)
    assert.equal(result.signal, null)
    return { status: result.status, error: result.stderr, output: get('output') }
  }
  return { env, cwd, path, put, get, run }
}

test('manual and automatic builds bind the package version to the exact client tag before staging', t => {
  const { env, cwd, path, put, get, run } = fixture(t, ['git', 'cp'])
  symlinkSync(process.execPath, path('bin/node'))
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.test')
  mkdirSync(path('scripts'))
  put('package.json', JSON.stringify({ name: 'arcadia-eternity', version: '1.0.0' }))
  const tool = 'scripts/stage-released-base.mjs'
  put(tool, 'throw new Error("old tool")')
  git('add', tool, 'package.json')
  git('commit', '-qm', 'release')
  const tag = 'arcadia-eternity-v1.0.0'
  git('tag', '-am', 'release', tag)
  const source = git('rev-parse', 'HEAD')
  const version = steps.find(step => step.id === 'version')
  const select = variables =>
    run(version.run, {
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      REQUESTED_VERSION: '',
      REQUESTED_TAG: '',
      STAGE_ONLY: 'false',
      REBUILD: 'false',
      ...variables,
    })

  const tagged = select({})
  assert.equal(tagged.status, 0, tagged.error)
  assert.match(tagged.output, /^version=1\.0\.0$/m)
  assert.match(tagged.output, /^publish=true$/m)
  assert.notEqual(select({ REQUESTED_VERSION: '2.0.0' }).status, 0)
  assert.notEqual(select({ REQUESTED_VERSION: '1.0.0\npublish=true' }).status, 0)
  assert.notEqual(select({ REBUILD: 'true' }).status, 0)
  put(tool, 'import {writeFileSync} from "node:fs"; writeFileSync("staged", "current")')
  git('commit', '-qam', 'new tool, same version')
  const other = git('rev-parse', 'HEAD')
  assert.notEqual(select({ REQUESTED_VERSION: '1.0.0' }).status, 0)
  assert.notEqual(select({}).status, 0)
  const candidate = select({ STAGE_ONLY: String(build.on.workflow_dispatch.inputs.stage_only.default) })
  assert.equal(candidate.status, 0, candidate.error)
  assert.ok(candidate.output.includes('source_commit=' + other))
  assert.doesNotMatch(candidate.output, /^publish=/m)
  assert.equal(steps.at(-1).if, "steps.version.outputs.publish == 'true'")

  const automatic = { GITHUB_EVENT_NAME: 'repository_dispatch', REQUESTED_VERSION: '1.0.0', REQUESTED_TAG: tag }
  assert.notEqual(select({ ...automatic, REQUESTED_TAG: 'unexpected' }).status, 0)
  assert.notEqual(select({ ...automatic, REQUESTED_VERSION: '' }).status, 0)
  git('tag', 'arcadia-eternity-v2.0.0')
  assert.notEqual(select({ REBUILD: 'true', REQUESTED_VERSION: '2.0.0' }).status, 0)
  const rebuilt = select({ REBUILD: 'true', REQUESTED_VERSION: '1.0.0' })
  assert.equal(rebuilt.output, tagged.output, rebuilt.error)
  const stage = run(steps[steps.indexOf(version) + 1].run, { REBUILD: 'true' })
  assert.equal(stage.status, 0, stage.error)
  assert.equal(get('staged'), 'current')
  git('switch', '--quiet', '--detach', other)
  const dispatched = select(automatic)
  assert.equal(dispatched.status, 0, dispatched.error)
  assert.equal(dispatched.output, tagged.output)
  assert.equal(git('rev-parse', 'HEAD'), source)
})

test('development and candidate metadata never publish floating release tags', () => {
  const dev = workflow('build-docker.yaml').jobs['build-docker'].steps
  const metadata = list => list.find(step => step.id === 'meta').with
  assert.equal(metadata(dev).flavor, 'latest=false')
  assert.deepEqual(metadata(dev).tags.trim().split('\n'), [
    'type=sha,prefix=dev-,format=long',
    'type=raw,value=dev,enable={{is_default_branch}}',
  ])
  assert.equal(metadata(steps).flavor, 'latest=false')
  assert.equal(metadata(steps).tags.trim(), 'type=raw,value=candidate-${{ steps.version.outputs.source_commit }}')
  for (const list of [dev, steps])
    assert.equal(list.find(step => step.id === 'build').with.tags.trim(), '${{ steps.meta.outputs.tags }}')
})

test('a late old build cannot replace the pending deployment for the current production tree', async () => {
  const requested = []
  const repos = {
    getCommit({ ref }) {
      assert.equal(ref, 'heads/production')
      return { data: { sha: 'merge', commit: { tree: { sha: 'new' } } } }
    },
    createDispatchEvent({ client_payload }) {
      requested.push(client_payload.source_commit)
    },
  }
  for (const tree of ['new', 'old', 'new']) {
    await runInNewContext('(async () => {' + steps.at(-1).with.script + '})()', {
      github: { rest: { repos } },
      context: { repo: {} },
      core: { notice() {} },
      process: { env: { SOURCE_TREE: tree, SOURCE_COMMIT: 'source-' + tree } },
    })
  }
  assert.deepEqual(requested, ['source-new', 'source-new'])
})

test('serialized deployment rechecks the target before SSH and after health, with a manual rollback path', t => {
  const { run, put, get } = fixture(t, ['mktemp', 'rm', 'tr', 'sha256sum', 'cat', 'tee', 'grep'])
  const runnerCommit = 'd'.repeat(40)
  put('source', helper)
  assert.equal(deploy.concurrency, 'production-server')
  assert.equal(login.if, "steps.deploy.outputs.promote == 'true'")
  assert.equal(promote.if, login.if)
  const helpers = `
    gh() {
      case "$*" in
        'api -H Accept: application/vnd.github.raw+json repos/Owner/Repo/contents/ops/production/deploy?ref=${runnerCommit}')
          cat source;;
        'api repos/Owner/Repo/commits/tags/arcadia-eternity-v1.0.0')
          echo '{"sha":"'$TAG_COMMIT'","commit":{"tree":{"sha":"release"}}}';;
        'api repos/Owner/Repo/commits/heads/production')
          echo '{"sha":"merge","commit":{"tree":{"sha":"'$(<target)'"}}}';;
        *) return 2;;
      esac
    }
    ssh() {
      read -r input
      echo "$input" >>ssh-log
      if [[ "$HOST_SCRIPT" == legacy ]]; then
        # The old helper merged extra fields into the last variable.
        read -r _ revision <<< "$input"
        [[ "$revision" =~ ^[0-9a-f]{40}$ ]] || return 2
      fi
      echo "$AFTER" >target
      case "$HOST_SCRIPT" in
        silent) echo "Already running $REVISION";;
        stale) echo "deploy-ok $DIGEST $REVISION ${'0'.repeat(64)}";;
        lost) echo "deploy-ok $input"; return 255;;
        *) echo "deploy-ok $input";;
      esac
    }
    curl() { echo '{"status":"'$HEALTH'"}'; }
    docker() { echo "$*" >>docker-log; }
  `
  function request({ target = 'release', manual = false, ...overrides } = {}) {
    put('target', target)
    put('ssh-log', '')
    put('docker-log', '')
    const env = {
      GITHUB_EVENT_NAME: manual ? 'workflow_dispatch' : 'repository_dispatch',
      GITHUB_REPOSITORY: 'Owner/Repo',
      GITHUB_SHA: runnerCommit,
      HOST_SCRIPT: 'current',
      VERSION: manual ? '' : '1.0.0',
      DIGEST: digest,
      REVISION: revision,
      HOST: 'fixture',
      DEPLOY_KEY: 'fixture',
      KNOWN_HOSTS: 'fixture',
      AFTER: target,
      TAG_COMMIT: revision,
      HEALTH: 'ok',
      ...overrides,
    }
    const result = run(helpers + cutover.run, env)
    if (result.status === 0 && result.output === 'promote=true\n') {
      const tagged = run(helpers + promote.run, env)
      assert.equal(tagged.status, 0, tagged.error)
    }
    return [result.status, get('ssh-log').trim(), get('docker-log').trim()]
  }
  const ssh = digest + ' ' + revision + ' ' + sha(helper)
  const image = 'ghcr.io/owner/repo'
  const tags = `buildx imagetools create --prefer-index=false --tag ${image}:v1.0.0 --tag ${image}:production --tag ${image}:latest ${image}@${digest}`
  assert.deepEqual(request(), [0, ssh, tags])
  assert.deepEqual(request({ target: 'newer' }), [0, '', ''])
  assert.deepEqual(request({ AFTER: 'newer' }), [0, ssh, ''])
  assert.deepEqual(request({ target: 'newer', manual: true }), [0, ssh, ''])
  for (const host of ['legacy', 'silent', 'stale', 'lost']) {
    const [status, input, promoted] = request({ HOST_SCRIPT: host })
    assert.notEqual(status, 0)
    assert.equal(input, ssh)
    assert.equal(promoted, '')
  }
  assert.notEqual(request({ manual: true, HOST_SCRIPT: 'silent' })[0], 0)
  assert.deepEqual(request({ HEALTH: 'error' }), [1, ssh, ''])
  assert.deepEqual(request({ manual: true, DIGEST: 'latest' }), [1, '', ''])
  assert.deepEqual(request({ VERSION: 'v1.0.0' }), [1, '', ''])
  const mismatch = request({ TAG_COMMIT: 'b'.repeat(40) })
  assert.notEqual(mismatch[0], 0)
  assert.deepEqual(mismatch.slice(1), ['', ''])
})

test('healthy retry reconciles the digest without restarting, failed writes and failed health never report success', t => {
  const { path, run, put, get } = fixture(t, ['date', 'tar', 'gzip', 'mktemp', 'mv', 'rm', 'sha256sum'])
  const script = helper.replace('cd /opt/battle', 'cd "$RUNNER_TEMP"')
  assert.ok(!script.includes('/opt/'))
  put('deploy', script)
  mkdirSync(path('state'))
  mkdirSync(path('backup'))
  for (const file of ['state/identity.json', 'state/server.sqlite', 'crossdomain.xml', 'runtime.env'])
    put(file, 'fixture')
  const helpers = `
    flock() { :; }
    docker() {
      case "$*" in
        'compose config --images') echo "repo@$BATTLE_DIGEST";;
        'image inspect -f '*) echo "$REVISION";;
        'image inspect '*|'image ls '*) :;;
        'compose ps '*) echo fixture;;
        'inspect -f '*) echo "repo@$(<live)";;
        'compose stop '*) echo stop >>calls;;
        'compose up '*) echo up >>calls; echo "$BATTLE_DIGEST" >live;;
        *) return 98;;
      esac
    }
    curl() {
      if [[ "$FAULT" == unhealthy && "$(<live)" == "$NEXT" ]]; then return 1; fi
      echo '{"status":"ok","serverId":"arcadia-official","accountProviders":["email","github"]}'
    }
    mktemp() {
      if [[ "$FAULT" == readonly ]]; then return 1; fi
      command mktemp "$@"
    }
    mv() {
      if [[ "$FAULT" == interrupted ]]; then exit 143; fi
      if [[ "$FAULT" == rename ]]; then return 1; fi
      command mv "$@"
    }
  `
  function reset() {
    put('live', previous)
    put('.env', 'BATTLE_DIGEST=' + previous + '\n')
  }
  function attempt(fault = '', expected = sha(script)) {
    put('calls', '')
    const input = [digest, revision, expected].join(' ')
    const result = run(
      helpers + 'source ./deploy >result',
      { FAULT: fault, NEXT: digest, REVISION: revision },
      input + '\n',
    )
    assert.equal(
      get('result')
        .trim()
        .split('\n')
        .includes('deploy-ok ' + input),
      result.status === 0,
    )
    if (fault === 'readonly' || fault === 'rename') assert.match(result.error, /Failed to persist/)
    return [result.status, get('live').trim(), get('.env').trim(), get('calls').trim().split('\n').filter(Boolean)]
  }
  const oldPin = 'BATTLE_DIGEST=' + previous
  const newPin = 'BATTLE_DIGEST=' + digest
  reset()
  assert.deepEqual(attempt('', ''), [2, previous, oldPin, []])
  assert.deepEqual(attempt('', sha('other build')), [2, previous, oldPin, []])
  assert.deepEqual(attempt(), [0, digest, newPin, ['stop', 'up']])
  assert.deepEqual(attempt(), [0, digest, newPin, []])
  reset()
  assert.deepEqual(attempt('unhealthy'), [1, previous, oldPin, ['stop', 'up', 'up']])
  assert.deepEqual(attempt('rename'), [1, previous, oldPin, ['stop', 'up', 'up']])
  assert.deepEqual(attempt('interrupted'), [143, digest, oldPin, ['stop', 'up']])
  assert.deepEqual(attempt('readonly'), [1, digest, oldPin, []])
  assert.deepEqual(attempt(), [0, digest, newPin, []])
})

test('host installation preserves the last helper and validates the operator-selected file before replacing it', t => {
  const { cwd, path, run, put, get } = fixture(t, [
    'bash',
    'cat',
    'cmp',
    'cp',
    'grep',
    'mktemp',
    'mv',
    'rm',
    'sha256sum',
  ])
  const install = read('ops/production/install-deploy').replace('cd /opt/battle', 'cd "$RUNNER_TEMP"')
  const legacy = '#!/bin/bash\ncd /opt/battle\nexec 9>deploy.lock\nexport BATTLE_DIGEST="$digest"\nexit 0\n'
  put('active', legacy)
  chmodSync(path('active'), 0o755)
  put('runtime.env', 'fixture')
  put('backup', read('ops/production/backup'))
  chmodSync(path('backup'), 0o755)
  const update = (data, expected = sha(data), target = path('active'), busy = '') =>
    run(
      'flock() { [[ -z "$BUSY" ]]; }\nset -- "$TARGET" "$EXPECTED"\n' + install,
      { TARGET: target, EXPECTED: expected, BUSY: busy },
      data,
    )
  const backups = () => readdirSync(cwd).filter(name => name.startsWith('active.previous.'))
  assert.notEqual(update(helper, sha('wrong')).status, 0)
  assert.notEqual(update(helper + 'if \n').status, 0)
  assert.notEqual(update(helper, sha(helper), path('active'), 'busy').status, 0)
  assert.notEqual(update(helper, sha(helper), path('runtime.env')).status, 0)
  assert.notEqual(update(helper, sha(helper), path('backup')).status, 0)
  assert.notEqual(update(get('backup')).status, 0)
  symlinkSync(path('active'), path('link'))
  assert.notEqual(update(helper, sha(helper), path('link')).status, 0)
  assert.equal(get('active'), legacy)
  assert.equal(get('runtime.env'), 'fixture')
  assert.equal(get('backup'), read('ops/production/backup'))
  assert.equal(backups().length, 0)
  const result = update(helper)
  assert.equal(result.status, 0, result.error)
  assert.equal(get('active'), helper)
  assert.equal(update(helper).status, 0)
  assert.equal(backups().length, 1)
  assert.equal(get(backups()[0]), legacy)
  assert.equal(update(get(backups()[0]), sha(legacy)).status, 0)
  assert.equal(get('active'), legacy)
})
