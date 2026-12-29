import { baseName, baseVersion, officialContentDirectories } from './stage-released-base.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { planBatch, sdkPackages } from './release-batch.mjs'
import { selectBattleJobs } from './battle-ci-scope.mjs'

const file = '.release-please-manifest.json'
const stable = 'releases/stable.json'
const bundle = 'packs/bundled-releases.json'
const [base, ...environments] = officialContentDirectories()
const read = path => readFileSync(path, 'utf8')
const prior = JSON.parse(read(file))
const body = '---\n<details><summary>data-pack-base: 7.99.0</summary>\n</details>\n---\nfooter'
const format = value => JSON.stringify(value, null, 2) + '\n'
function fixture() {
  const versions = { ...prior, [base]: '7.99.0' }
  const changes = new Map()
  const get = path => changes.get(path) ?? read(path)
  function bump(path, version) {
    const pkg = path + '/package.json'
    versions[path] = version
    changes.set(pkg, format({ ...JSON.parse(read(pkg)), version }))
    changes.set(file, format(versions))
  }
  bump(base, versions[base])
  return { get, changes, bump }
}

test('one base release updates the three direct dependencies, stable and bundle exactly once', () => {
  const { get, changes, bump } = fixture()
  bump(environments[1], '7.90.0')
  const notes = body.replace(
    '</details>',
    '</details>\n<details><summary>environment-training-120: 7.90.0</summary>\n</details>',
  )
  const batch = planBatch(read, get, notes, '2026-12-22')
  for (const [path, text] of batch.changes) changes.set(path, text)
  assert.equal(batch.versions[environments[1]], '7.90.0')
  const channel = JSON.parse(get(stable)).stable
  assert.equal(channel.revision, JSON.parse(read(stable)).stable.revision + 1)
  assert.equal(channel.base.version, '7.99.0')
  assert.doesNotMatch(get(stable), /integrity|digest/)
  for (const path of environments) {
    const pkg = JSON.parse(get(path + '/package.json'))
    const original = JSON.parse(read(path + '/package.json'))
    assert.deepEqual(pkg.dependencies, { ...original.dependencies, [baseName]: 'workspace:7.99.0' })
    assert.equal(baseVersion(pkg), '7.99.0')
    assert.equal(channel.environments[pkg.arcadiaEnvironment.id].version, pkg.version)
    assert.equal(JSON.parse(get(bundle))[path], path.slice(6) + '-v' + pkg.version)
    assert.equal(batch.body.split('<summary>' + path.slice(6) + ': ').length, 2)
    assert.ok(!('arcadiaApproval' in pkg || 'arcadiaShippedDependencies' in pkg || 'arcadiaBaseVersion' in pkg))
  }
  assert.equal(get('pnpm-lock.yaml').split('specifier: workspace:7.99.0').length, 4)
  const repeat = planBatch(read, get, batch.body, '2026-12-23')
  assert.equal(repeat.changes.size, 0)
  assert.equal(repeat.body, batch.body)
})

test('a base release takes its engine requirement into stable without changing the live channel early', () => {
  const { get, changes } = fixture()
  const path = base + '/package.json'
  const pkg = JSON.parse(get(path))
  pkg.engines.arcadia = '^7.42.0'
  changes.set(path, format(pkg))
  const batch = planBatch(read, get, body, '2026-12-22')
  assert.equal(JSON.parse(batch.changes.get(stable)).stable.engine, pkg.engines.arcadia)
})

test('a single environment release does not bump its peers or the base', () => {
  const path = environments[0]
  const pkg = JSON.parse(read(path + '/package.json'))
  const versions = { ...prior, [path]: '7.98.0' }
  const get = f =>
    f === file ? format(versions) : f === path + '/package.json' ? format({ ...pkg, version: versions[path] }) : read(f)
  const batch = planBatch(read, get, '<details><summary>environment-default: 7.98.0</summary></details>', '2026-12-22')
  assert.deepEqual([...batch.changes.keys()].sort(), [bundle, stable].sort())
  assert.equal(JSON.parse(batch.changes.get(stable)).stable.engine, JSON.parse(read(stable)).stable.engine)
  assert.equal(JSON.parse(batch.changes.get(stable)).stable.environments['builtin-server'].version, '7.98.0')
})

test('metadata CI scope requires exact generated pins, lock and version changes', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-scope-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  git('config', 'user.name', 'test')
  git('config', 'user.email', 'test@example.test')
  const { get, changes } = fixture()
  const batch = planBatch(read, get, body, '2026-12-22')
  for (const [path, text] of batch.changes) changes.set(path, text)
  function commit(entries) {
    for (const [file, text] of entries) {
      mkdirSync(join(cwd, dirname(file)), { recursive: true })
      writeFileSync(join(cwd, file), text)
    }
    git('add', '.')
    git('commit', '-qm', 'fixture')
    return git('rev-parse', 'HEAD')
  }
  const before = commit([...changes.keys()].map(f => [f, read(f)]))
  const after = commit(changes)
  const scope = sha => selectBattleJobs('pull_request', { pull_request: { base: { sha: before }, head: { sha } } }, cwd)
  assert.equal(scope(after).profile, 'metadata')
  const push = selectBattleJobs('push', { before, after, ref: 'refs/heads/main' }, cwd, () => ({
    workflow_runs: [{ event: 'push', head_branch: 'main', head_sha: before, conclusion: 'success' }],
  }))
  assert.equal(push.profile, 'metadata')
  const path = environments[0] + '/package.json'
  const modified = JSON.parse(get(path))
  modified.arcadiaEnvironment.name += '!'
  assert.equal(scope(commit([[path, format(modified)]])).profile, 'full')
  assert.equal(
    scope(
      commit([
        [path, get(path)],
        ['pnpm-lock.yaml', get('pnpm-lock.yaml') + '# extra change\n'],
      ]),
    ).profile,
    'full',
  )
})

test('prepares the release branch in a separate index and submits only the reviewed head', t => {
  const dir = mkdtempSync(join(tmpdir(), 'release-remote-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const repo = join(dir, 'repository')
  const remote = join(dir, 'origin.git')
  const branch = 'release-please--branches--main'
  const sdkBranch = branch + '--components--content-sdk'
  const sdkFiles = [
    ...sdkPackages.map(dir => 'packages/' + dir + '/package.json'),
    'packages/content-dev/template/package.json',
    'examples/ugc/slow/package.json',
  ]
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim()
  git('init', '--bare', remote)
  git('init', '--initial-branch=main')
  git('config', 'user.name', 'test')
  git('config', 'user.email', 'test@example.test')
  git('remote', 'add', 'origin', remote)
  git('commit', '--allow-empty', '-qm', 'previous main')
  const { get, changes } = fixture()
  const plan = planBatch(read, get, body, '2026-12-22')
  for (const path of new Set([...changes.keys(), ...plan.changes.keys(), ...sdkFiles])) {
    mkdirSync(join(repo, dirname(path)), { recursive: true })
    writeFileSync(join(repo, path), read(path))
  }
  git('add', '.')
  git('commit', '-qm', 'base')
  git('switch', '-c', branch)
  for (const [path, text] of changes) writeFileSync(join(repo, path), text)
  git('commit', '-qam', 'chore: release main')
  git('push', 'origin', branch, 'main')
  git('switch', '-c', sdkBranch, 'main')
  const version = '7.98.1'
  writeFileSync(join(repo, file), format({ ...prior, packages: version }))
  for (const path of sdkFiles) {
    const pkg = JSON.parse(read(path))
    if (pkg.version === prior.packages) pkg.version = version
    else {
      for (const name of Object.keys(pkg.devDependencies))
        if (name.startsWith('@arcadia-eternity/')) pkg.devDependencies[name] = version
    }
    writeFileSync(join(repo, path), format(pkg))
  }
  git('commit', '-qam', 'chore: release content-sdk')
  git('push', 'origin', sdkBranch)
  git('switch', 'main')
  writeFileSync(join(dir, 'body'), body)
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
set -eu
case "$2" in
  list)
    case "$6" in
      ${branch}) id=1 ;;
      ${sdkBranch}) id=2 ;;
      *) exit 1 ;;
    esac
    ID=$id HEAD=$(git rev-parse origin/"$6") node -e 'console.log(JSON.stringify([{number:+process.env.ID,author:{login:"app/github-actions"},headRefOid:process.env.HEAD,body:require("fs").readFileSync("../body","utf8")}]))'
    ;;
  edit) cat >../body ;;
  view) echo '{"statusCheckRollup":[]}' ;;
  merge) echo "$@" >../merge ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 },
  )
  const run = (...args) =>
    execFileSync(process.execPath, [join(process.cwd(), 'scripts/release.mjs'), ...args], {
      cwd: repo,
      stdio: 'pipe',
      env: { ...process.env, PATH: dir + ':' + process.env.PATH, GITHUB_SHA: git('rev-parse', 'HEAD') },
    })
  const sdkHead = git('rev-parse', 'origin/' + sdkBranch)
  assert.match(run('--sdk').toString(), /packages.*7\.98\.1/)
  assert.throws(() => run('--sdk', '--prepare'))
  run('--sdk', '--merge')
  assert.equal(read(join(dir, 'merge')).trim(), 'pr merge 2 --squash --match-head-commit ' + sdkHead)
  assert.equal(read(join(dir, 'body')), body)
  assert.throws(() => run('--merge'))
  // Another push reached main before preparation of the previous revision started.
  const originalHead = git('rev-parse', 'origin/' + branch)
  git('switch', '--detach', 'main~')
  assert.match(run('--prepare').toString(), /main 已前进/)
  git('switch', '--detach', sdkBranch)
  assert.throws(() => run('--prepare'))
  assert.equal(git('ls-remote', 'origin', 'refs/heads/' + branch).split('\t')[0], originalHead)
  assert.equal(read(join(dir, 'body')), body)
  git('switch', 'main')
  run('--prepare')
  const sha = git('rev-parse', 'origin/' + branch)
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(JSON.parse(git('show', sha + ':' + stable)).stable.base.version, '7.99.0')
  assert.equal(read(join(dir, 'body')).match(/<summary>/g).length, 4)
  run('--prepare')
  assert.equal(git('rev-parse', 'origin/' + branch), sha)
  run('--merge')
  const merged = 'pr merge 1 --squash --match-head-commit ' + sha
  assert.equal(read(join(dir, 'merge')).trim(), merged)

  // A stale combined PR and a partial SDK bump must both fail closed.
  git('switch', sdkBranch)
  git('restore', '--source=main', 'packages/protocol/package.json')
  git('commit', '-qam', 'partial release')
  git('push', 'origin', sdkBranch)
  assert.throws(() => run('--sdk', '--merge'), /发行 PR 含有额外修改/)
  git('switch', '-C', branch, sha)
  writeFileSync(join(repo, file), format({ ...plan.versions, packages: version }))
  git('commit', '-qam', 'combined release')
  git('push', 'origin', branch)
  assert.match(run().toString(), /packages.*7\.98\.1/)
  assert.throws(() => run('--merge'), /发行 PR 的组件与目标不符/)
  assert.equal(read(join(dir, 'merge')).trim(), merged)
})
