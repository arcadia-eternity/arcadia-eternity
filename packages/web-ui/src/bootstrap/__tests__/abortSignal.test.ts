import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function legacySignal() {
  class LegacySignal extends AbortSignal {}
  for (const key of ['any', 'timeout']) Object.defineProperty(LegacySignal, key, { writable: true })
  Object.defineProperty(LegacySignal.prototype, 'throwIfAborted', { writable: true })
  vi.stubGlobal('AbortSignal', LegacySignal)
  await import('../abortSignal')
  return LegacySignal
}

it('keeps native methods when present', async () => {
  const { any, timeout } = AbortSignal
  const { throwIfAborted } = AbortSignal.prototype
  const constructors = [AbortSignal, AbortController, globalThis.fetch]
  await import('../abortSignal')
  if (any) expect(AbortSignal.any).toBe(any)
  if (timeout) expect(AbortSignal.timeout).toBe(timeout)
  if (throwIfAborted) expect(AbortSignal.prototype.throwIfAborted).toBe(throwIfAborted)
  expect([AbortSignal, AbortController, globalThis.fetch]).toEqual(constructors)
})

it('forwards the first cancellation from either the environment or battle', async () => {
  const Signal = await legacySignal()
  for (const first of [0, 1]) {
    const pair = [new AbortController(), new AbortController()]
    const result = Signal.any(pair.map(c => c.signal))
    expect(result.aborted).toBe(false)
    const reason = Error('closed')
    pair[first].abort(reason)
    pair[1 - first].abort()
    expect(result.reason).toBe(reason)
    expect(() => Signal.prototype.throwIfAborted.call(result)).toThrow(reason)
  }
})

it('handles empty and pre-aborted inputs and cloud request deadlines', async () => {
  vi.useFakeTimers()
  const Signal = await legacySignal()
  expect(Signal.any([]).aborted).toBe(false)
  const outer = new AbortController()
  const deadline = Signal.timeout(20000)
  const request = Signal.any([outer.signal, deadline])
  vi.advanceTimersByTime(20000)
  expect(request.reason.name).toBe('TimeoutError')
  outer.abort('closed')
  expect(Signal.any([outer.signal, deadline]).reason).toBe('closed')
})
