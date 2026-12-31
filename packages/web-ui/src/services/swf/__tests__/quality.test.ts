import { afterEach, expect, it, vi } from 'vitest'
import { observeSwfRatio, swfQuality } from '../quality'

afterEach(() => {
  swfQuality.value = 'native'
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
  function resumeAfter(seconds: number) {
    const next = new AbortController()
    observeSwfRatio(value => values.push(value), next.signal)
    tick((now += seconds * 1000))
    return next
  }
  return { values, run, controller, resumeAfter }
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

it('backs off repeated failed promotions and clears the penalty after stable playback', () => {
  const { values, run, controller } = fixture('iPhone')
  run(2, 50)
  run(6, 20)
  for (const delay of [30, 60, 120, 120]) {
    run(2, 50)
    expect(values.at(-1)).toBe(0.75)
    const count = values.length
    run(delay - 1, 20)
    expect(values).toHaveLength(count)
    run(1, 20)
    expect(values.at(-1)).toBe(1)
  }
  run(11, 20)
  run(2, 50)
  run(6, 20)
  expect(values.slice(-2)).toEqual([0.75, 1])
  controller.abort()
})

it('allows lower tiers to recover during native backoff and applies manual changes immediately', () => {
  const { values, run, controller } = fixture('Windows NT', 0)
  run(2, 50)
  run(6, 20)
  run(4, 50)
  run(12, 20)
  expect(values).toEqual([0, 1.5, 0, 1.5, 1, 1.5])
  swfQuality.value = 'native'
  expect(values.at(-1)).toBe(0)
  controller.abort()
})

it('still requires six smooth seconds when the retry delay expires', () => {
  const { values, run, controller } = fixture('Android')
  run(2, 50)
  run(6, 20)
  run(2, 50)
  run(25, 40)
  run(5, 20)
  expect(values.at(-1)).toBe(0.75)
  run(1, 20)
  expect(values.at(-1)).toBe(1)
  controller.abort()
})

it('keeps the reduced ratio, remaining cooldown and retry count across battles', () => {
  const { values, run, controller, resumeAfter } = fixture('iPhone')
  run(2, 50)
  run(6, 20)
  run(2, 50)
  run(10, 20)
  controller.abort()
  expect(cancelAnimationFrame).toHaveBeenCalledOnce()
  const next = resumeAfter(180)
  expect(values).toEqual([1, 0.75, 1, 0.75, 0.75])
  run(19, 20)
  expect(values.at(-1)).toBe(0.75)
  run(1, 20)
  expect(values.at(-1)).toBe(1)
  next.abort()
  const third = resumeAfter(180)
  run(2, 50)
  run(59, 20)
  expect(values.at(-1)).toBe(0.75)
  run(1, 20)
  expect(values.at(-1)).toBe(1)
  third.abort()
})

it('resets the adaptive state when the user changes quality between battles', () => {
  const { values, run, controller, resumeAfter } = fixture('Android')
  run(2, 50)
  run(6, 20)
  run(2, 50)
  controller.abort()
  swfQuality.value = 'high'
  swfQuality.value = 'auto'
  const next = resumeAfter(1)
  expect(values.at(-1)).toBe(1)
  run(2, 50)
  run(6, 20)
  expect(values.slice(-2)).toEqual([0.75, 1])
  next.abort()
})
