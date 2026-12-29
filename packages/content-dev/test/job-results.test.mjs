import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AuthorJobs } from '../src/jobs.ts'
import { JobJournal } from '../src/job-journal.ts'

const receiptLimit = 2 * 1024 * 1024

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'author-job-results-'))
  const workspace = new EventEmitter()
  workspace.root = root
  workspace.revisionCalls = 0
  workspace.revision = async () => {
    workspace.revisionCalls++
    return 'revision'
  }
  workspace.snapshot = async () => ({ diagnostics: [] })
  const journal = new JobJournal(root)
  const sessions = []
  async function open(script) {
    const executable = script && join(root, 'output.mjs')
    if (script) await writeFile(executable, `#!${process.execPath}\n${script}\n`, { mode: 0o700 })
    const jobs = new AuthorJobs(workspace, { executable })
    sessions.push(jobs)
    await jobs.initialize()
    return jobs
  }
  t.after(async () => {
    for (const jobs of sessions) if (!jobs.closed) await jobs.close()
    await rm(root, { recursive: true, force: true })
  })
  return { workspace, jobs: await open(), journal, open }
}
function receipt(overrides = {}) {
  return {
    jobId: randomUUID(),
    kind: 'test',
    state: 'succeeded',
    phase: 'finished',
    stale: false,
    sourceRevision: 'revision',
    contentRevision: 'revision',
    environmentId: 'default',
    createdAt: Date.now(),
    diagnostics: [],
    output: '',
    outputCursor: overrides.output?.length ?? 0,
    ...overrides,
  }
}

test('reconnected sessions discover paginated compact jobs and retain candidate identity', async t => {
  const { jobs, journal } = await fixture(t)
  const first = receipt({
    kind: 'preview',
    output: 'old log\n'.repeat(10000),
    diagnostics: Array.from({ length: 101 }, (_, index) => ({ code: 'TEST', message: `failure ${index}` })),
    result: {
      candidate: { packageName: 'example', integrity: 'sha512-example', build: 'build-id', sdkApi: 6 },
      preview: { endpoint: 'http://127.0.0.1:12345/private', clientPath: '/preview', url: 'http://example/preview' },
      environmentLock: { file: 'debug/environments/test.package-lock.json', version: 'lock' },
      sourceRevisions: { '@example/dependency': 'revision' },
      files: Array.from({ length: 5000 }, (_, index) => `file-${index}`),
      unbounded: 'x'.repeat(50000),
    },
  })
  const second = receipt({ createdAt: first.createdAt + 1 })
  await journal.save(first, true)
  await journal.save(second, false)
  const listed = await jobs.queryJobs({ limit: 1 })
  assert.equal(listed.total, 2)
  assert.equal(listed.nextOffset, 1)
  assert.equal(listed.items[0].jobId, second.jobId)
  assert.equal('output' in listed.items[0], false)
  assert.equal('result' in listed.items[0], false)
  assert.ok(JSON.stringify(listed).length < 2000)
  const filtered = await jobs.queryJobs({ kind: 'preview', state: 'succeeded' })
  assert.equal(filtered.items[0].jobId, first.jobId)
  assert.equal(filtered.nextOffset, null)
  const details = await jobs.queryJob({ jobId: first.jobId })
  assert.equal(details.phase, first.phase)
  assert.equal(details.outputStartCursor, 0)
  assert.equal(details.outputCursor, first.output.length)
  assert.equal('output' in details, false)
  assert.equal(details.diagnosticCount, 101)
  assert.equal(details.diagnostics.length, 100)
  assert.equal(details.diagnosticsTruncated, true)
  assert.deepEqual(details.result.candidate, first.result.candidate)
  assert.deepEqual(details.result.preview, first.result.preview)
  assert.equal(details.result.fileCount, 5000)
  assert.equal('files' in details.result, false)
  assert.equal('unbounded' in details.result, false)
  // Existing consumers retain the original full receipt interface.
  assert.equal(jobs.get(first.jobId).output, first.output)
  assert.equal(jobs.list()[1].result.files.length, 5000)
})

test('log cursors remain monotonic after truncation and reconnect without duplicate output', async t => {
  const { jobs, journal } = await fixture(t)
  const job = receipt({ output: 'abcdefghij', outputCursor: 110 })
  await journal.save(job, false)
  const first = await jobs.readJobOutput({ jobId: job.jobId, cursor: 0, limit: 4 })
  assert.deepEqual(first, {
    jobId: job.jobId,
    text: 'abcd',
    cursor: 100,
    nextCursor: 104,
    endCursor: 110,
    truncated: true,
    hasMore: true,
    unit: 'utf16',
  })
  const second = await jobs.readJobOutput({ jobId: job.jobId, cursor: first.nextCursor, limit: 4 })
  assert.equal(second.text, 'efgh')
  assert.equal(second.truncated, false)
  await journal.save({ ...job, output: 'fghijklmno', outputCursor: 115 }, false)
  const third = await jobs.queryJob({ jobId: job.jobId, includeOutput: true, afterCursor: second.nextCursor, limit: 4 })
  assert.equal(third.output.text, 'ijkl')
  assert.equal(third.output.nextCursor, 112)
  const last = await jobs.readJobOutput({ jobId: job.jobId, cursor: 112 })
  assert.equal(last.text, 'mno')
  assert.equal(last.hasMore, false)
  assert.equal((await jobs.readJobOutput({ jobId: job.jobId, cursor: last.nextCursor })).text, '')
  await assert.rejects(jobs.readJobOutput({ jobId: job.jobId, cursor: 116 }), { code: 'TASK_QUERY_INVALID' })
})

test('receipt limits include JSON escapes and never retain a partial surrogate pair', async t => {
  const { journal, jobs } = await fixture(t)
  const job = receipt({ outputCursor: 2000000 })
  const overhead = Buffer.byteLength(JSON.stringify({ pid: process.pid, live: false, job }))
  const budget = receiptLimit - overhead
  // Fill the exact budget after escaping, with enough room for only part of the preceding emoji.
  const unit = '\u0000"\\\n测'
  const bytes = Buffer.byteLength(JSON.stringify(unit)) - 2
  const exact = unit.repeat(Math.floor(budget / bytes)) + 'x'.repeat(budget % bytes)
  job.output = exact
  await journal.save(job, false)
  const file = journal.file(job.jobId)
  assert.equal((await stat(file)).size, receiptLimit)
  await jobs.refresh()
  assert.equal(jobs.get(job.jobId).output, exact)
  const suffix = exact.slice(1) + 'xxx'
  job.output = '🙂' + suffix
  await journal.save(job, false)
  assert.equal((await stat(file)).size, receiptLimit - 3)
  await jobs.refresh()
  assert.equal(jobs.get(job.jobId).output, suffix)
  // A valid but oversized receipt written elsewhere still fails the reader's size check.
  await writeFile(file, JSON.stringify({ pid: process.pid, live: false, job }))
  assert.deepEqual(await journal.read(), [])
})

test('overfull diagnostics and result data preserve terminal state and candidate identity', async t => {
  const { journal, jobs } = await fixture(t)
  const candidate = { integrity: 'sha512-example', build: 'build-id', environmentRevision: 'env' }
  const job = receipt({
    state: 'failed',
    finishedAt: new Date().toISOString(),
    diagnostics: Array.from({ length: 1000 }, () => ({ code: 'TEST', message: '诊'.repeat(1000) })),
    result: { candidate, files: ['测'.repeat(750000)] },
    output: 'finished',
  })
  await journal.save(job, false)
  assert.ok((await stat(journal.file(job.jobId))).size <= receiptLimit)
  const details = await jobs.queryJob({ jobId: job.jobId, includeOutput: true })
  assert.equal(details.state, 'failed')
  assert.equal(details.finishedAt, job.finishedAt)
  assert.equal(details.diagnosticCount, job.diagnostics.length + 1)
  assert.equal(details.diagnosticsTruncated, true)
  assert.ok(details.diagnostics.some(item => item.code === 'TASK_RECEIPT_TRUNCATED'))
  assert.ok(details.diagnostics.some(item => item.code === 'TEST'))
  assert.deepEqual(details.result.candidate, candidate)
  assert.equal(details.output.text, 'finished')
  assert.equal(job.diagnostics.length, 1000)
  assert.equal(job.result.files.length, 1)
})

test('an oversized candidate retains its identity and live control endpoint', async t => {
  const { journal, jobs } = await fixture(t)
  const identity = { integrity: 'sha512-preview', environmentRevision: 'env' }
  const preview = { endpoint: 'http://127.0.0.1:12345/private', clientPath: '/preview' }
  const job = receipt({
    kind: 'preview',
    phase: 'ready',
    result: {
      candidate: { ...identity, members: ['测'.repeat(750000)] },
      sourceRevisions: { dependency: 'x'.repeat(receiptLimit) },
      preview,
    },
  })
  await journal.save(job, true)
  const details = await jobs.queryJob({ jobId: job.jobId })
  assert.deepEqual(details.result.candidate, identity)
  assert.deepEqual(details.result.preview, preview)
  assert.equal(details.stale, true)
  await jobs.cancel(job.jobId)
  assert.equal(await journal.cancelled(job.jobId), true)
})

test('waiting observes peer progress without repeatedly hashing the source tree', async t => {
  const { jobs, journal, workspace } = await fixture(t)
  const job = receipt({ state: 'running', phase: 'testing', output: 'start', outputCursor: 5 })
  await journal.save(job, false)
  workspace.revisionCalls = 0
  const pending = jobs.queryJob({ jobId: job.jobId, waitMs: 1000, afterCursor: 5 })
  await new Promise(resolve => setTimeout(resolve, 50))
  await journal.save({ ...job, output: 'start done', outputCursor: 10 }, false)
  const result = await pending
  assert.equal(result.outputCursor, 10)
  assert.equal(result.state, 'running')
  assert.equal(workspace.revisionCalls, 2)
  assert.equal('output' in result, false)
  const started = Date.now()
  const immediate = await jobs.queryJob({ jobId: job.jobId, waitMs: 1000, afterCursor: 5 })
  assert.equal(immediate.outputCursor, 10)
  assert.ok(Date.now() - started < 500)
})

test('wait duration is bounded and closing wakes a pending reader', async t => {
  const { jobs, journal } = await fixture(t)
  const job = receipt({ state: 'running', phase: 'testing' })
  await journal.save(job, false)
  let started = Date.now()
  const unchanged = await jobs.queryJob({ jobId: job.jobId, waitMs: 40 })
  assert.equal(unchanged.state, 'running')
  assert.ok(Date.now() - started >= 30)
  assert.ok(Date.now() - started < 1000)
  started = Date.now()
  const pending = jobs.queryJob({ jobId: job.jobId, waitMs: 10000 })
  await new Promise(resolve => setTimeout(resolve, 30))
  await jobs.close()
  await pending
  assert.ok(Date.now() - started < 1000)
  await assert.rejects(jobs.queryJob({ jobId: job.jobId, waitMs: 10001 }), { code: 'TASK_QUERY_INVALID' })
  await assert.rejects(jobs.queryJobs({ limit: 101 }), { code: 'TASK_QUERY_INVALID' })
})

test('real child output records an absolute cursor across the retained log limit', async t => {
  const { open } = await fixture(t)
  const jobs = await open("process.stdout.write('x'.repeat(1024 * 1024 + 20) + 'END')")
  let job = await jobs.start({ kind: 'check' })
  while (['queued', 'running'].includes(job.state)) job = await jobs.queryJob({ jobId: job.jobId, waitMs: 1000 })
  assert.equal(job.state, 'succeeded')
  assert.equal(job.outputCursor, 1024 * 1024 + 23)
  assert.equal(job.outputStartCursor, 23)
  const tail = await jobs.readJobOutput({ jobId: job.jobId, cursor: job.outputCursor - 3 })
  assert.equal(tail.text, 'END')
  assert.equal(tail.truncated, false)
  assert.equal(jobs.get(job.jobId).output.length, 1024 * 1024)
})

test('large Chinese logs remain discoverable by peers and after restart', async t => {
  const { open, jobs: peer, journal } = await fixture(t)
  const owner = await open("process.stdout.write('测'.repeat(750000) + '结束🙂')")
  let job = await owner.start({ kind: 'check' })
  const { jobId } = job
  while (['queued', 'running'].includes(job.state)) job = await owner.queryJob({ jobId, waitMs: 1000 })
  await owner.refresh()
  assert.equal(job.state, 'succeeded')
  assert.equal(job.outputCursor, 750004)
  assert.equal(owner.get(jobId).output.length, job.outputCursor)
  assert.ok((await stat(journal.file(jobId))).size <= receiptLimit)
  const remote = await peer.queryJob({ jobId, includeOutput: true, limit: 5 })
  assert.equal(remote.state, 'succeeded')
  assert.equal(remote.outputCursor, job.outputCursor)
  assert.ok(remote.outputStartCursor > 0)
  assert.equal(remote.output.cursor, remote.outputStartCursor)
  assert.equal(remote.output.truncated, true)
  assert.equal(remote.output.text, '测'.repeat(5))
  assert.equal(remote.output.hasMore, true)
  await owner.close()
  const reopened = await open()
  const restored = await reopened.queryJob({ jobId, afterCursor: 750000, includeOutput: true })
  assert.equal(restored.state, 'succeeded')
  assert.equal(restored.outputStartCursor, remote.outputStartCursor)
  assert.equal(restored.output.text, '结束🙂')
  assert.equal(restored.output.truncated, false)
  assert.equal(restored.output.nextCursor, 750004)
  assert.equal(restored.output.hasMore, false)
})

test('a peer can cancel a running child with a truncated log', { timeout: 15000 }, async t => {
  const { open, jobs: peer } = await fixture(t)
  const owner = await open("process.stdout.write('🙂'.repeat(524288) + 'x')\nsetInterval(() => {}, 1000)")
  const { jobId } = await owner.start({ kind: 'check' })
  let job = owner.get(jobId)
  while (job.state === 'running' && job.outputCursor < 1048577)
    job = await owner.queryJob({ jobId, waitMs: 1000, afterCursor: job.outputCursor })
  assert.equal(job.state, 'running')
  assert.ok(owner.get(jobId).output.startsWith('🙂'))
  assert.equal(owner.get(jobId).output.length, 1048575)
  await owner.refresh()
  const remote = await peer.queryJob({ jobId, includeOutput: true, limit: 3 })
  assert.equal(remote.output.text, '🙂')
  assert.equal(remote.output.truncated, true)
  const next = await peer.readJobOutput({ jobId, cursor: remote.output.nextCursor, limit: 1 })
  assert.equal(next.text, '🙂')
  assert.equal(next.nextCursor, remote.output.cursor + 4)
  await peer.cancel(jobId)
  let stopped = remote
  while (stopped.state === 'running') stopped = await peer.queryJob({ jobId, waitMs: 1000 })
  assert.equal(stopped.state, 'cancelled')
  assert.equal(stopped.outputCursor, 1048577)
})

test('incremental decoding preserves Unicode split across child output chunks', async t => {
  const { open } = await fixture(t)
  const jobs = await open(
    "for (const byte of Buffer.from('开始🙂结束')) { process.stdout.write(Buffer.from([byte])); await new Promise(resolve => setTimeout(resolve, 2)) }",
  )
  let job = await jobs.start({ kind: 'check' })
  while (['queued', 'running'].includes(job.state)) job = await jobs.queryJob({ jobId: job.jobId, waitMs: 1000 })
  const output = await jobs.readJobOutput({ jobId: job.jobId })
  assert.equal(output.text, '开始🙂结束')
  assert.equal(output.nextCursor, 6)
  assert.equal(job.phase, 'finished')
})
