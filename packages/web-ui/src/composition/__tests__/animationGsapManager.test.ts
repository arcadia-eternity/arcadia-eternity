import gsap from 'gsap'
import { afterEach, describe, test, expect, vi, beforeEach } from 'vitest'
import { render } from 'vue'
import type { AnimationStateMachine } from '../animationStateMachine'
import { AnimationGsapManager } from '../animationGsapManager'

vi.mock('gsap', () => {
  const timeline = vi.fn(() => ({ kill: vi.fn() }))
  const to = vi.fn(() => ({ kill: vi.fn() }))
  return { default: { timeline, to, ticker: { frame: 0, tick: vi.fn() } } }
})

vi.mock('vue', () => ({
  render: vi.fn(),
}))

describe('AnimationGsapManager', () => {
  let gsapManager: AnimationGsapManager
  let mockStateMachine: {
    registerTween: ReturnType<typeof vi.fn>
    unregisterTween: ReturnType<typeof vi.fn>
    incrementTempDom: ReturnType<typeof vi.fn>
    decrementTempDom: ReturnType<typeof vi.fn>
  }

  beforeEach(() => {
    vi.clearAllMocks()
    gsapManager = new AnimationGsapManager()
    mockStateMachine = {
      registerTween: vi.fn(),
      unregisterTween: vi.fn(),
      incrementTempDom: vi.fn(),
      decrementTempDom: vi.fn(),
    }
    gsapManager.attach(mockStateMachine as unknown as AnimationStateMachine)
  })

  afterEach(() => {
    gsapManager.killAll()
    vi.useRealTimers()
  })

  test('ticks once per manager only during stalled frames and stops on cancellation', async () => {
    vi.useFakeTimers()
    const left = gsapManager.createTweenPlayback({}, { id: 'left', duration: 1 })
    const right = gsapManager.createTweenPlayback({}, { id: 'right', duration: 1 })
    const ticker = gsap.ticker as { frame: number; tick: () => void }
    ticker.frame++
    vi.advanceTimersByTime(100)
    expect(ticker.tick).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(ticker.tick).toHaveBeenCalledTimes(1)
    ticker.frame++
    vi.advanceTimersByTime(100)
    expect(ticker.tick).toHaveBeenCalledTimes(1)
    gsapManager.killAll()
    expect(await Promise.all([left.finished, right.finished])).toEqual(['cancelled', 'cancelled'])
    expect(vi.getTimerCount()).toBe(0)
  })

  test('finishes a stalled one-second entrance after three seconds with callbacks enabled', async () => {
    vi.useFakeTimers()
    const done = vi.fn()
    const { tween, finished } = gsapManager.createTweenPlayback({}, { id: 'entry', duration: 1, onComplete: done })
    const options = vi.mocked(gsap.to).mock.calls.at(-1)![1] as gsap.TweenVars
    const totalProgress = vi.fn(() => options.onComplete?.())
    Object.assign(tween, {
      paused: () => false,
      repeat: () => 0,
      delay: () => 0,
      totalDuration: () => 1,
      totalProgress,
    })
    vi.advanceTimersByTime(2999)
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(totalProgress).toHaveBeenCalledWith(1, false)
    expect(await finished).toBe('completed')
    expect(done).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('createTimeline registers tween and calls stateMachine.registerTween', () => {
    const id = `timeline-${Date.now()}-1`
    gsapManager.createTimeline({ id })
    expect(mockStateMachine.registerTween).toHaveBeenCalledWith(id)
  })

  test('createTween registers tween and calls stateMachine.registerTween', () => {
    const id = `tween-${Date.now()}-2`
    gsapManager.createTween({}, { id })
    expect(mockStateMachine.registerTween).toHaveBeenCalledWith(id)
  })

  test('registerTempHost adds DOM element to tracking set', () => {
    const host = document.createElement('div')
    gsapManager.registerTempHost(host)
    expect(mockStateMachine.incrementTempDom).toHaveBeenCalled()
    expect(gsapManager.getActiveCount()).toBe(0)
  })

  test('removeTempHost removes DOM element from tracking set', () => {
    const host = document.createElement('div')
    gsapManager.registerTempHost(host)
    gsapManager.removeTempHost(host)
    expect(mockStateMachine.decrementTempDom).toHaveBeenCalled()
  })

  test('killAll kills all tweens', () => {
    const id1 = `tween-${Date.now()}-kill1`
    const id2 = `tween-${Date.now()}-kill2`
    const tween1 = gsapManager.createTween({}, { id: id1 })
    const tween2 = gsapManager.createTween({}, { id: id2 })
    gsapManager.killAll()
    expect(tween1.kill).toHaveBeenCalled()
    expect(tween2.kill).toHaveBeenCalled()
  })

  test('killAll cleans up all temp DOM hosts', () => {
    const parent = document.createElement('div')
    const host = document.createElement('div')
    parent.appendChild(host)
    gsapManager.registerTempHost(host)
    gsapManager.killAll()
    expect(render).toHaveBeenCalledWith(null, host)
    expect(parent.contains(host)).toBe(false)
  })

  test('getActiveCount returns count of registered tweens', () => {
    expect(gsapManager.getActiveCount()).toBe(0)
    gsapManager.createTween({}, { id: `tween-${Date.now()}-count1` })
    expect(gsapManager.getActiveCount()).toBe(1)
    gsapManager.createTween({}, { id: `tween-${Date.now()}-count2` })
    expect(gsapManager.getActiveCount()).toBe(2)
  })

  test('isAnyActive returns true when tweens exist, false when empty', () => {
    expect(gsapManager.isAnyActive()).toBe(false)
    gsapManager.createTween({}, { id: `tween-${Date.now()}-active` })
    expect(gsapManager.isAnyActive()).toBe(true)
    gsapManager.killAll()
    expect(gsapManager.isAnyActive()).toBe(false)
  })

  test('reset calls killAll and clears tempHosts', () => {
    const id = `tween-${Date.now()}-reset`
    const tween = gsapManager.createTween({}, { id })
    const host = document.createElement('div')
    gsapManager.registerTempHost(host)
    gsapManager.reset()
    expect(tween.kill).toHaveBeenCalled()
    expect(render).toHaveBeenCalledWith(null, host)
    expect(gsapManager.getActiveCount()).toBe(0)
    expect(gsapManager.isAnyActive()).toBe(false)
  })
})
