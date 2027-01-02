import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'
import { resolvePreview } from './resolve-toy-preview.mjs'

const branch = 'codex/expedition-release'
const repository = 'local/project'
const sha = 'a'.repeat(40)
const tag = 'arcadia-eternity-v9.1.0'

function preview({ source = sha, release = '', head = branch } = {}) {
  const artifact = {
    id: 358,
    name: 'expedition-toy-' + source,
    expired: false,
    workflow_run: { id: 15, head_branch: head },
  }
  const step = { conclusion: 'success', name: 'Create preview from artifact 358' + (release ? ' · ' + release : '') }
  const upload = { name: 'upload', conclusion: 'success', steps: [step] }
  const run = {
    id: 15,
    head_repository: { full_name: repository },
    head_branch: head,
    head_sha: sha,
    path: '.github/workflows/expedition-toy.yml',
    run_attempt: 2,
    event: release ? 'workflow_dispatch' : 'push',
    conclusion: 'success',
    html_url: 'https://github.com/local/project/actions/runs/15',
  }
  const routes = new Map([
    ['commits/tags/' + release, { sha: source }],
    ['actions/artifacts?name=' + artifact.name + '&per_page=100&page=1', { artifacts: [artifact] }],
    ['actions/artifacts/358', artifact],
    ['actions/runs/15', run],
    ['actions/runs/15/attempts/2/jobs', { jobs: [upload] }],
  ])
  const find = (options = {}) =>
    resolvePreview({ branch: head, repository, sha, tag: release, ...options }, path => {
      assert.ok(routes.has(path), path)
      return routes.get(path)
    })
  return { artifact, step, run, upload, find }
}

test('pins the exact successful upload of the current attempt, including a reused artifact from a partial retry', () => {
  const { find, run } = preview()
  const expected = { run: 15, artifact: '358', attempt: 2, url: run.html_url }
  assert.deepEqual(find(), expected)
  assert.deepEqual(find({ runId: '15' }), expected)
})
test('release jobs can build a tag older than the workflow head, but only for the requested immutable source', () => {
  const { find, artifact, step } = preview({ head: 'main', release: tag, source: 'b'.repeat(40) })
  assert.equal(find().run, 15)
  assert.equal(find({ runId: '15', tag: '' }).artifact, '358')
  step.name = 'Create preview from artifact 358 · data-pack-base-v1.0.0'
  assert.throws(() => find(), /找不到/)
  step.name = 'Create preview from artifact 358 · ' + tag
  artifact.name = 'expedition-toy-' + sha
  assert.throws(() => find({ runId: '15', tag: '' }), /找不到/)
})
test('a successful upload followed by failed review cannot be selected by tag or run ID', () => {
  const { find, run } = preview({ head: 'main', release: tag })
  run.conclusion = 'failure'
  for (const options of [{}, { runId: '15', tag: '' }]) {
    assert.throws(() => find(options), /找不到.*核对 Toy 后台.*原标签.*关闭 auto_submit.*新运行 ID/)
  }
})
test('explicit runs cannot bypass workflow, ref, repository, artifact and step checks', () => {
  for (const change of [
    p => (p.run.head_repository.full_name = 'fork/other'),
    p => (p.run.head_branch = 'main'),
    p => (p.run.conclusion = 'failure'),
    p => (p.run.event = 'pull_request'),
    p => (p.run.head_sha = '0'.repeat(40)),
    p => (p.run.path = '.github/workflows/other.yml'),
    p => (p.upload.conclusion = 'failure'),
    p => (p.upload.conclusion = 'skipped'),
    p => p.upload.steps.push(p.step),
    p => (p.step.conclusion = 'failure'),
    p => (p.artifact.expired = true),
    p => (p.artifact.workflow_run.id = 23),
    p => (p.artifact.id = 359),
  ]) {
    const p = preview()
    change(p)
    assert.throws(() => p.find({ runId: '15' }), /找不到/)
  }
  for (const bad of [{ runId: '1/2' }, { tag, branch: 'main', runId: '15' }, { branch: 'fork' }, { tag }]) {
    assert.throws(() => preview().find(bad))
  }
})
function workflow(name) {
  return parse(readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8'))
}
test('the uploader has no checkout or author scripts, and review supports manual and reusable invocation', () => {
  const preview = workflow('expedition-toy'),
    review = workflow('expedition-toy-submit')
  assert.deepEqual(Object.keys(review.on), ['workflow_call', 'workflow_dispatch'])
  assert.deepEqual(review.on.workflow_call.secrets, { TOY_SESSION_TOKEN: { required: true } })
  for (const [flow, name] of [
    [preview, 'upload'],
    [review, 'submit'],
  ]) {
    const job = flow.jobs[name]
    assert.equal(job.environment, 'expedition-toy')
    assert.deepEqual(
      job.steps.filter(s => s.uses).map(s => s.uses.split('@')[0]),
      ['actions/download-artifact'],
    )
    assert.deepEqual(
      job.steps.flatMap(s => s.env?.TOY_SESSION_TOKEN ?? []),
      ['${{ secrets.TOY_SESSION_TOKEN }}'],
    )
    for (const [key, j] of Object.entries(flow.jobs)) {
      if (key === name) continue
      const { secrets, ...rest } = j
      if (flow === preview && key === 'review') {
        assert.deepEqual(secrets, { TOY_SESSION_TOKEN: '${{ secrets.TOY_SESSION_TOKEN }}' })
      } else assert.equal(secrets, undefined)
      assert.doesNotMatch(JSON.stringify(rest), /TOY_SESSION_TOKEN/)
    }
  }
  assert.doesNotMatch(JSON.stringify(preview), /--yes/)
  assert.match(JSON.stringify(review.jobs.submit), /--yes/)
  // Deploy tokens cannot change Toy visibility.
  assert.doesNotMatch(JSON.stringify(review.jobs.submit), /--visibility\b/)
  assert.doesNotMatch(JSON.stringify(preview.jobs.upload), /TOY_PREVIEW_PUBLIC_KEY|pkeyutl/)
  assert.match(preview.jobs.verify.steps.map(s => s.run).join('\n'), /build:expedition:toy[\s\S]*toy_doctor\.py/)
})
test('the standalone Toy build refreshes workspace dependencies before bundling', () => {
  const root = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const web = JSON.parse(readFileSync(new URL('../packages/web-ui/package.json', import.meta.url), 'utf8'))
  assert.equal(root.scripts['build:expedition:toy'], 'pnpm --filter @arcadia-eternity/web-ui build:toy')
  assert.equal(web.scripts['build:toy'], 'run-s build:deps build:toy-only')
  assert.match(web.scripts['build:toy-only'], /^vite build --mode expedition-toy && node scripts\/package-toy\.mjs$/)
})

test('joint tags dispatch one client preview and npm retries dispatch none', () => {
  const jobs = workflow('release-please').jobs
  const dispatch = jobs['preview-expedition']
  assert.equal(
    Object.values(jobs).filter(j => JSON.stringify(j).includes('gh workflow run expedition-toy.yml')).length,
    1,
  )
  assert.match(dispatch.if, /github.run_attempt == '1'/)
  assert.match(dispatch.steps[0].run, /-F auto_submit=true/)
  assert.match(dispatch.if, /inputs.npm_tag == ''/)
  assert.match(dispatch.steps[0].env.TAG, /client_release \|\| needs.release.outputs.base_tag/)
})

test('the preview shell prints the preview URL without a key and suppresses the CLI error stream', t => {
  const dir = mkdtempSync(join(tmpdir(), 'expedition-preview-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const url = 'https://www.bilibili.com/toy/preview/test-fixture'
  const summary = join(dir, 'summary')
  // Exercise the actual upload step without credentials, network, or a live Toy binary.
  writeFileSync(
    join(dir, 'toy'),
    `#!/bin/sh
echo 'simulated-error-stream' >&2
echo '${JSON.stringify({ preview_url: url })}'
`,
    { mode: 0o700 },
  )
  const result = spawnSync('bash', ['-c', workflow('expedition-toy').jobs.upload.steps.at(-1).run], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      TOY_SESSION_TOKEN: 'offline-fixture',
      TOY_ID: '1',
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_RUN_ID: '421',
    },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  assert.equal(result.stdout.trim(), `Toy preview: ${url}`)
  assert.equal(readFileSync(summary, 'utf8').trim(), `本次预览 · <${url}>`)
})

test('preview failures report the upload stage without exposing CLI output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'expedition-upload-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'package'))
  writeFileSync(join(dir, 'package/expedition-toy.zip'), 'zip')
  writeFileSync(
    join(dir, 'toy'),
    '#!/bin/sh\necho private-output\necho "upload/init failed: private-error" >&2\nexit 4\n',
    {
      mode: 0o700,
    },
  )
  const result = spawnSync('bash', ['-c', workflow('expedition-toy').jobs.upload.steps.at(-1).run], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      TOY_SESSION_TOKEN: 'offline-fixture',
      TOY_ID: '1',
      RUNNER_TEMP: dir,
    },
  })
  assert.equal(result.status, 1)
  assert.match(result.stdout, /Toy upload\/init failed for 3 bytes/)
  assert.doesNotMatch(result.stdout + result.stderr, /private-output|private-error|offline-fixture/)
})

test('Toy push and tagged releases use the full CDN profile by default', () => {
  const preview = workflow('expedition-toy')
  assert.equal(preview.on.workflow_dispatch.inputs.full_cdn.default, true)
  assert.equal(
    preview.jobs.verify.env.TOY_FULL_CDN,
    "${{ (github.event_name == 'push' || inputs.release_tag || inputs.full_cdn) && '1' || '0' }}",
  )
})

test('verify-only cannot publish a selectable artifact, deploy or submit even when auto-submit is set', () => {
  const preview = workflow('expedition-toy')
  const { verify, upload, review } = preview.jobs
  assert.equal(preview.on.workflow_dispatch.inputs.verify_only.default, false)
  assert.match(preview.jobs.source.if, /github.event_name == 'workflow_dispatch' && \(inputs.verify_only \|\|/)
  assert.equal(verify.environment, undefined)
  assert.ok(verify.steps.some(step => step.run?.includes('pnpm test:toy')))
  assert.equal(verify.steps.find(step => step.id === 'package').if, '${{ !inputs.verify_only }}')
  assert.equal(upload.if, '${{ !inputs.verify_only }}')
  assert.match(review.if, /!inputs.verify_only && inputs.auto_submit/)
})

test('automatic review requires an opted-in first release upload and uses its exact artifact', () => {
  const preview = workflow('expedition-toy')
  const review = preview.jobs.review
  assert.equal(preview.on.workflow_dispatch.inputs.auto_submit.default, false)
  assert.deepEqual(review.needs, ['verify', 'upload'])
  assert.equal(review.uses, './.github/workflows/expedition-toy-submit.yml')
  assert.deepEqual(review.if.split(/\s*&&\s*/), [
    "github.event_name == 'workflow_dispatch'",
    "github.ref == 'refs/heads/main'",
    "github.run_attempt == '1'",
    '!inputs.verify_only',
    'inputs.auto_submit',
    "inputs.release_tag != ''",
  ])
  assert.deepEqual(review.with, {
    release_tag: '${{ inputs.release_tag }}',
    artifact_id: '${{ needs.verify.outputs.artifact }}',
  })
  const { select, submit } = workflow('expedition-toy-submit').jobs
  assert.match(select.if, /^!inputs.artifact_id &&/)
  assert.match(submit.if, /github.run_attempt == '1'/)
  assert.match(submit.if, /needs.select.result == 'skipped' && github.ref == 'refs\/heads\/main'/)
  assert.match(submit.if, /inputs.release_tag != '' && inputs.artifact_id != ''/)
  assert.equal(submit.steps[0].with['artifact-ids'], '${{ inputs.artifact_id || needs.select.outputs.artifact }}')
  assert.equal(submit.steps[0].with['run-id'], '${{ needs.select.outputs.run || github.run_id }}')
})

test('Toy review retries only transient pre-submit failures with an older backend record', t => {
  const step = workflow('expedition-toy-submit').jobs.submit.steps.find(s => s.run?.includes('--yes')).run
  for (const [error, record, calls, status] of [
    ['upload/part: context deadline exceeded', 'old', 'update mylist update', 0],
    ['upload/init: timeout', 'new', 'update mylist', 4],
    ['upload/init: timeout', 'offline', 'update mylist', 4],
    ['upload/complete: timeout', 'old', 'update mylist', 4],
    ['upload/part success\nsubmit timeout', 'old', 'update mylist', 4],
    ['HTTP 403', 'old', 'update mylist', 4],
  ]) {
    const dir = mkdtempSync(join(tmpdir(), 'toy-review-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    writeFileSync(
      join(dir, 'toy'),
      `#!/bin/sh
echo "$1" >> calls
echo "private-error $TOY_SESSION_TOKEN" >&2
if [ "$1" = mylist ]; then
  [ "$RECORD" != offline ] || exit 3
  stamp=1
  if [ "$RECORD" = new ]; then stamp=$(date +%s); fi
  printf '{"list":[{"id":1,"submit_time":%s,"status":"published","version_id":42}]}\\n' "$stamp"
elif [ ! -f attempted ]; then
  touch attempted
  echo private-output
  echo "$ERROR" >&2
  exit 4
else
  echo '{"id":1,"status":"pending"}'
fi
`,
      { mode: 0o700 },
    )
    const summary = join(dir, 'summary')
    writeFileSync(summary, '')
    const result = spawnSync('bash', ['-c', step], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        TOY_ID: '1',
        TOY_SESSION_TOKEN: 'fixture-secret',
        RUNNER_TEMP: dir,
        GITHUB_STEP_SUMMARY: summary,
        ERROR: error,
        RECORD: record,
      },
    })
    const log = result.stdout + result.stderr + readFileSync(summary, 'utf8')
    assert.equal(result.status, status, log)
    assert.equal(readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').join(' '), calls)
    assert.doesNotMatch(log, /private-|fixture-secret/)
    assert.match(log, error === 'HTTP 403' ? /403/ : /timeout/)
    if (record === 'new') assert.match(log, /published.*42/)
  }
})

test('automatic review failures explain how to recover without resubmitting the failed run', t => {
  const step = workflow('expedition-toy-submit').jobs.submit.steps.at(-1)
  assert.equal(step.if, "failure() && inputs.artifact_id != ''")
  const dir = mkdtempSync(join(tmpdir(), 'toy-recovery-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const summary = join(dir, 'summary')
  const result = spawnSync('bash', ['-c', step.run], {
    cwd: dir,
    encoding: 'utf8',
    env: { GITHUB_STEP_SUMMARY: summary },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(readFileSync(summary, 'utf8'), /核对 Toy 后台.*原标签.*关闭 auto_submit.*核对.*摘要.*preview_run_id/)
})
