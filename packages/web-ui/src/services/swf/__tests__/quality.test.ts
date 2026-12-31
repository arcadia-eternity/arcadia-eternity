import { afterEach, expect, it, vi } from 'vitest'
import { observeSwfRatio, swfQuality } from '../quality'

afterEach(() => {
  swfQuality.value = 'auto'
  localStorage.clear()
  vi.unstubAllGlobals()
})

function fixture(userAgent: string, maxTouchPoints = 5) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints })
  vi.stubGlobal('devicePixelRatio', 3)
  let tick: FrameRequestCallback
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((fn: FrameRequestCallback) => {
      tick = fn
      return 1
    }),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const controller = new AbortController()
  const values: number[] = []
  observeSwfRatio(value => values.push(value), controller.signal)
  let now = 1
  tick!(now)
  function run(seconds: number, interval: number) {
    for (let i = 0; i < (seconds * 1000) / interval; i++) tick((now += interval))
  }
  return { values, run, controller }
}

it.each(['iPhone', 'Android', 'Macintosh'])('caps automatic recovery on %s', userAgent => {
  const { values, run, controller } = fixture(userAgent)
  run(1, 50)
  run(1, 20)
  expect(values).toEqual([1])
  run(2, 50)
  run(5, 20)
  expect(values).toEqual([1, 0.75])
  run(1, 20)
  expect(values).toEqual([1, 0.75, 1])
  controller.abort()
  expect(cancelAnimationFrame).toHaveBeenCalled()
})

it('shares a single adaptive loop and switches all players to fixed settings', () => {
  const { values, run, controller } = fixture('Macintosh', 0)
  const second = vi.fn()
  observeSwfRatio(second, controller.signal)
  expect(requestAnimationFrame).toHaveBeenCalledTimes(2)
  run(6, 50)
  run(18, 20)
  expect(values).toEqual([0, 1.5, 1, 0.75, 1, 1.5, 0])
  swfQuality.value = 'smooth'
  expect(cancelAnimationFrame).toHaveBeenCalledOnce()
  swfQuality.value = 'high'
  expect(localStorage.getItem('swf.quality')).toBe('high')
  expect(second).toHaveBeenLastCalledWith(1.5)
  controller.abort()
  swfQuality.value = 'native'
  expect(second).toHaveBeenLastCalledWith(1.5)
})
