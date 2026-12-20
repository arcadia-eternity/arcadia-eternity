import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { generateKeyPairSync, privateDecrypt } from 'node:crypto'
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
  step.name = 'Create preview from artifact 358 · data-pack-base-v1.0.0'
  assert.throws(() => find(), /找不到/)
  step.name = 'Create preview from artifact 358 · ' + tag
  artifact.name = 'expedition-toy-' + sha
  assert.throws(() => find({ runId: '15', tag: '' }), /找不到/)
})
test('explicit runs cannot bypass workflow, ref, repository, artifact and step checks', () => {
  for (const change of [
    p => (p.run.head_repository.full_name = 'fork/other'),
    p => (p.run.head_branch = 'main'),
    p => (p.run.conclusion = 'failure'),
    p => (p.run.event = 'pull_request'),
    p => (p.run.head_sha = '0'.repeat(40)),
    p => (p.run.path = '.github/workflows/other.yml'),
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
test('the uploader has no checkout or author scripts, and review is an independent manual dispatch', () => {
  const preview = workflow('expedition-toy'),
    review = workflow('expedition-toy-submit')
  assert.deepEqual(Object.keys(review.on), ['workflow_dispatch'])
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
    assert.equal(job.steps.filter(s => s.env?.TOY_SESSION_TOKEN).length, 1)
    for (const [key, j] of Object.entries(flow.jobs))
      if (key !== name) assert.doesNotMatch(JSON.stringify(j), /TOY_SESSION_TOKEN/)
  }
  assert.doesNotMatch(JSON.stringify(preview), /--yes/)
  assert.match(JSON.stringify(review.jobs.submit), /--yes/)
  assert.match(preview.jobs.upload.steps.at(-1).run, /pkeyutl -encrypt/)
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
  assert.match(dispatch.if, /inputs.npm_tag == ''/)
  assert.match(dispatch.steps[0].env.TAG, /client_release \|\| needs.release.outputs.base_tag/)
})

test('the preview shell emits only OAEP ciphertext and suppresses the CLI error stream', t => {
  const dir = mkdtempSync(join(tmpdir(), 'expedition-preview-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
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
      PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_RUN_ID: '421',
    },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  const out = result.stdout.trim()
  const match = /^Toy preview \(encrypted\): ([A-Za-z0-9+/=]+)$/.exec(out)
  assert.ok(match)
  assert.equal(
    privateDecrypt({ key: privateKey, oaepHash: 'sha256' }, Buffer.from(match[1], 'base64')).toString().trim(),
    url,
  )
  assert.doesNotMatch(readFileSync(summary, 'utf8'), /preview\/test-fixture|simulated-error-stream|offline-fixture/)
})

test('preview failures report the upload stage without exposing CLI output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'expedition-upload-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'package'))
  writeFileSync(join(dir, 'package/expedition-toy.zip'), 'zip')
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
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
      PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
    },
  })
  assert.equal(result.status, 1)
  assert.match(result.stdout, /Toy upload\/init failed for 3 bytes/)
  assert.doesNotMatch(result.stdout + result.stderr, /private-output|private-error|offline-fixture/)
})
