import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runGitProcessTree } from '../src/git-process-tree.ts'

test('Windows waits for taskkill and Git close before caller cleanup', async () => {
  const child = Object.assign(new EventEmitter(), { pid: 123, kill: () => assert.fail('unexpected fallback') })
  const taskkill = Promise.withResolvers()
  const signal = new AbortController()
  const events = []
  const operation = runGitProcessTree(
    ['fetch'],
    { cwd: '.', env: {}, signal: signal.signal, maxBuffer: 100 },
    {
      platform: 'win32',
      spawn: () => child,
      kill: () => assert.fail('unexpected group signal'),
      exec: (command, args) => {
        assert.equal(command, 'taskkill.exe')
        assert.deepEqual(args, ['/PID', '123', '/T', '/F'])
        events.push('taskkill')
        return taskkill.promise
      },
    },
  ).finally(() => events.push('cleanup'))
  signal.abort()
  child.emit('close', null)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(events, ['taskkill'])
  taskkill.resolve()
  await assert.rejects(operation, { name: 'AbortError' })
  assert.deepEqual(events, ['taskkill', 'cleanup'])
})

for (const outcome of ['non-zero exit', 'spawn error', 'timeout']) {
  test(`Windows falls back after taskkill ${outcome} and closes inherited pipes`, { timeout: 1000 }, async () => {
    const signal = new AbortController()
    const stdout = new PassThrough()
    const events = []
    const child = Object.assign(new EventEmitter(), {
      pid: 123,
      stdout,
      kill: name => {
        events.push(name)
        child.emit('exit', null, name)
      },
      unref: () => assert.fail('expected close after destroying stdout'),
    })
    stdout.once('close', () => {
      events.push('pipe closed')
      child.emit('close', null)
    })
    const operation = runGitProcessTree(
      ['fetch'],
      {
        cwd: '.',
        env: {},
        signal: signal.signal,
        maxBuffer: 100,
        taskkillTimeoutMs: 10,
        terminationGraceMs: 20,
      },
      {
        platform: 'win32',
        spawn: () => child,
        kill: () => assert.fail('unexpected group signal'),
        exec: async (_command, _args, options) => {
          assert.equal(options.timeout, 10)
          if (outcome === 'timeout') {
            const timer = setTimeout(() => {}, 100)
            try {
              await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }))
              throw options.signal.reason
            } finally {
              clearTimeout(timer)
            }
          }
          throw Object.assign(new Error(outcome), { code: outcome === 'non-zero exit' ? 1 : 'ENOENT' })
        },
      },
    ).finally(() => events.push('cleanup'))
    signal.abort()
    await assert.rejects(operation, { name: 'AbortError' })
    assert.deepEqual(events, ['SIGKILL', 'pipe closed', 'cleanup'])
  })
}
