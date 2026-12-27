import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import assert from 'node:assert/strict'
import { planBatch } from './release-batch.mjs'
import { releaseMetadataOnly } from './battle-ci-scope.mjs'

const branch = 'release-please--branches--main'
const sdkBranch = branch + '--components--content-sdk'
const manifest = '.release-please-manifest.json'
const run = (cmd, args, input, env) =>
  execFileSync(cmd, args, { encoding: 'utf8', input, env, maxBuffer: 16 * 1024 * 1024 })
const git = (...args) => run('git', args).trim()
const gh = (...args) => run('gh', args).trim()

// Use a temporary index. Never run PR code, or modify a developer's checkout.
function commitBatch(head, changes) {
  const dir = mkdtempSync(join(tmpdir(), 'arcadia-release-'))
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') }
  try {
    run('git', ['read-tree', head], undefined, env)
    for (const [file, text] of changes) {
      const oid = run('git', ['hash-object', '-w', '--stdin'], text).trim()
      run('git', ['update-index', '--add', '--cacheinfo', '100644', oid, file], undefined, env)
    }
    const tree = run('git', ['write-tree'], undefined, env).trim()
    const sha = git('commit-tree', tree, '-p', head, '-m', 'chore: 同批更新官方环境、stable 和随附版本')
    git('push', 'origin', sha + ':refs/heads/' + branch)
    return sha
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function runRelease() {
  const args = process.argv.slice(2)
  const sdk = args[0] === '--sdk'
  if (sdk) args.shift()
  const mode = args[0] ?? '--preview'
  assert.ok(['--preview', '--prepare', '--merge'].includes(mode) && args.length <= 1)
  assert.ok(!sdk || mode !== '--prepare', 'SDK 发行无需同步官方环境')
  const target = sdk ? sdkBranch : branch
  const [pr] = JSON.parse(
    gh(
      'pr',
      'list',
      '--base',
      'main',
      '--head',
      target,
      '--json',
      'number,headRefOid,body,author,isCrossRepository,isDraft,url',
    ),
  )
  if (!pr) {
    console.log(sdk ? '当前没有待合并的 SDK 发行 PR' : '当前没有待合并的客户端或官方内容发行 PR')
  } else {
    assert.ok(
      !pr.isCrossRepository && !pr.isDraft && ['app/github-actions', 'github-actions[bot]'].includes(pr.author.login),
    )
    git('fetch', 'origin', 'main', target)
    const main = git('rev-parse', 'origin/main')
    if (mode === '--prepare' && process.env.GITHUB_SHA !== main) {
      // A newer push has its own preparation job. Never update its PR from an older checkout.
      assert.equal(process.env.GITHUB_SHA, git('rev-parse', 'HEAD'))
      git('merge-base', '--is-ancestor', 'HEAD', main)
      console.log('main 已前进，由新提交的工作流同步发行 PR')
      return
    }
    const head = git('rev-parse', 'origin/' + target)
    assert.equal(pr.headRefOid, head)
    const start = git('merge-base', main, head)
    if (start !== main) {
      // A push can land while Release Please is refreshing the branches.
      git(
        'diff',
        '--exit-code',
        start,
        main,
        '--',
        manifest,
        'releases/stable.json',
        'packs',
        'pnpm-lock.yaml',
        'package.json',
        'packages/*/package.json',
      )
    }
    const read = ref => path => run('git', ['show', ref + ':' + path])
    const versions = JSON.parse(read(main)(manifest))
    const next = JSON.parse(read(head)(manifest))
    const changed = Object.keys(next).filter(path => next[path] !== versions[path])
    const matchesTarget = sdk
      ? changed.length === 1 && changed[0] === 'packages'
      : !changed.includes('packages') && !pr.body.includes('<summary>content-sdk:')
    if (!matchesTarget) {
      const message = '发行 PR 的组件与目标不符，刷新前不能合并'
      if (mode !== '--preview') throw new Error(pr.url + ' ' + message)
      console.warn(message)
    }
    const batch = sdk
      ? { versions: next, body: pr.body, changes: new Map() }
      : planBatch(read(start), read(head), pr.body, new Date().toISOString().slice(0, 10))
    console.table(
      Object.entries(batch.versions)
        .filter(([path, v]) => versions[path] !== v)
        .map(([path, version]) => ({ path, version })),
    )
    console.log(pr.url)
    if (mode === '--prepare') {
      const sha = batch.changes.size ? commitBatch(head, batch.changes) : head
      if (batch.body !== pr.body) {
        assert.equal(git('ls-remote', 'origin', 'refs/heads/' + branch).split('\t')[0], sha)
        run('gh', ['pr', 'edit', String(pr.number), '--body-file', '-'], batch.body)
      }
    } else if (mode === '--merge') {
      assert.ok(!batch.changes.size && batch.body === pr.body, '发行 PR 还未完成同批选版')
      const files = git('diff', '--name-only', '--no-renames', start, head).split('\n')
      assert.ok(
        releaseMetadataOnly(files, { before: start, after: head }, process.cwd()),
        '发行 PR 含有额外修改或跨主版本变更，请在 GitHub 复核',
      )
      const checks = JSON.parse(gh('pr', 'view', String(pr.number), '--json', 'statusCheckRollup')).statusCheckRollup
      assert.ok(
        !checks.some(check => ['FAILURE', 'TIMED_OUT', 'ERROR'].includes(check.conclusion ?? check.state)),
        '发行 PR 存在失败的检查',
      )
      gh('pr', 'merge', String(pr.number), '--squash', '--match-head-commit', head)
    }
  }
}

if (import.meta.main) runRelease()
