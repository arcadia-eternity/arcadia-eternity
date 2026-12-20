import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import ClimaxEffectAnimation from '../ClimaxEffectAnimation.vue'

afterEach(() => vi.useRealTimers())

it('cancels a partially played intro without finishing the next one', async () => {
  vi.useFakeTimers()
  const onComplete = vi.fn()
  const wrapper = mount(ClimaxEffectAnimation, {
    props: { autoPlay: false, loop: false, frameDuration: 30, onComplete },
  })
  const first = wrapper.vm.play()
  await vi.advanceTimersByTimeAsync(45)
  expect(wrapper.vm.isPlaying()).toBe(true)
  wrapper.vm.stop()
  const second = wrapper.vm.play()
  await first
  expect(wrapper.vm.isPlaying()).toBe(true)
  expect(onComplete).not.toHaveBeenCalled()
  await vi.runAllTimersAsync()
  await second
  expect(onComplete).toHaveBeenCalledTimes(1)
  expect(wrapper.vm.isPlaying()).toBe(false)
  expect(wrapper.findAll('.effect-frame.visible')).toHaveLength(0)
  wrapper.unmount()
})

it('releases an active loop on unmount', async () => {
  vi.useFakeTimers()
  const onComplete = vi.fn()
  const wrapper = mount(ClimaxEffectAnimation, { props: { autoPlay: true, loop: true, onComplete } })
  await vi.advanceTimersByTimeAsync(1)
  wrapper.unmount()
  expect(vi.getTimerCount()).toBe(0)
  await vi.runAllTimersAsync()
  expect(onComplete).not.toHaveBeenCalled()
})
