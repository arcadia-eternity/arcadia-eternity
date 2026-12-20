import { mount, flushPromises } from '@vue/test-utils'
import { sha256Hex } from '@arcadia-eternity/const'
import { afterEach, expect, it, vi } from 'vitest'
import { useToyOwner } from '../cloudOwner'

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(window, 'toy')
})

const host = (getUserProfile: () => Promise<{ toyOpenId?: string }>) => {
  Object.assign(window, { toy: { getUserProfile } })
}
const probe = () =>
  mount({
    setup: useToyOwner,
    template: '<span>{{account}}</span>',
  })

it('changes Toy slots in one tab and ignores stale foreground lookups', async () => {
  const view = probe()
  try {
    expect(view.text()).toBe('local')
    let id = 'one'
    let next: Promise<{ toyOpenId?: string }> | undefined
    const get = vi.fn(() => next ?? Promise.resolve({ toyOpenId: id, nickname: ` 用户${id} ` }))
    host(get)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.text()).toBe(sha256Hex('one'))
    let release!: () => void
    next = new Promise(resolve => {
      release = () => resolve({ toyOpenId: 'one' })
    })
    window.dispatchEvent(new Event('focus'))
    next = undefined
    id = 'two'
    window.dispatchEvent(new Event('pageshow'))
    await flushPromises()
    release()
    await flushPromises()
    expect(view.text()).toBe(sha256Hex('two'))
    expect(view.vm.name).toBe('用户two')
    get.mockRejectedValueOnce(Error('offline'))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.text()).toBe(sha256Hex('two'))
    expect(view.vm.name).toBe('用户two')
    id = ''
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.text()).toBe('local')
    expect(view.vm.name).toBe('')
  } finally {
    view.unmount()
  }
})

it('clears the previous identity while a replacement SDK times out, then opens offline', async () => {
  vi.useFakeTimers()
  host(async () => ({ toyOpenId: 'owner' }))
  const view = probe()
  try {
    await vi.advanceTimersByTimeAsync(1)
    expect(view.text()).toBe(sha256Hex('owner'))
    const get = vi.fn(() => new Promise<{ toyOpenId?: string }>(() => {}))
    host(get)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(1)
    expect(view.text()).toBe('')
    await vi.advanceTimersByTimeAsync(2000)
    expect(view.text()).toBe('local')
    view.unmount()
    window.dispatchEvent(new Event('focus'))
    expect(get).toHaveBeenCalledTimes(1)
  } finally {
    if (view.exists()) view.unmount()
  }
})
