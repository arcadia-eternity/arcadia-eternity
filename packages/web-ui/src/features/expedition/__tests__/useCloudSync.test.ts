import { mount } from '@vue/test-utils'
import { ref, shallowRef, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { useCloudSync } from '../useCloudSync'

const { inspect, upload, download } = vi.hoisted(() => ({ inspect: vi.fn(), upload: vi.fn(), download: vi.fn() }))
const { restore, settings } = vi.hoisted(() => ({
  restore: vi.fn().mockResolvedValue(undefined),
  settings: { shouldAutoConnect: false },
}))
vi.mock('@/services/profile', () => ({ profileReady: () => true }))
vi.mock('@/stores/connectionSettings', () => ({ useConnectionSettingsStore: () => settings }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAccount: true, serverUrl: 'https://game.example', restoreAccountProof: restore }),
}))
vi.mock('../cloudAdapters', () => ({ lampCloud: () => ({}) }))
vi.mock('../cloudSync', () => ({ inspectSync: inspect }))

it('batches local writes, pauses on conflicts and restores only at home', async () => {
  vi.useFakeTimers()
  const saved = shallowRef<{ sequence: number }>()
  const view = ref('home')
  const busy = ref(false)
  const game = { saved, view, busy, saves: shallowRef({}), environment: shallowRef({ content: {} }) }
  const wrapper = mount({
    setup: () => useCloudSync(game as unknown as Parameters<typeof useCloudSync>[0], false),
    template: '<span>{{status}}</span>',
  })
  try {
    inspect.mockResolvedValue({ decision: 'upload', upload })
    saved.value = { sequence: 1 }
    await nextTick()
    await vi.advanceTimersByTimeAsync(0)
    expect(upload).toHaveBeenCalledTimes(1)
    saved.value = { sequence: 2 }
    await nextTick()
    await vi.advanceTimersByTimeAsync(2000)
    saved.value = { sequence: 3 }
    await nextTick()
    await vi.advanceTimersByTimeAsync(2499)
    expect(upload).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(upload).toHaveBeenCalledTimes(2)
    inspect.mockResolvedValue({ decision: 'conflict', upload, download })
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.text()).toContain('请选择')
    expect(upload).toHaveBeenCalledTimes(2)
    expect(download).not.toHaveBeenCalled()
    inspect.mockResolvedValue({ decision: 'download', download })
    download.mockImplementation(async beforeCommit => {
      beforeCommit()
      return { sequence: 4 }
    })
    view.value = 'journey'
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(download).not.toHaveBeenCalled()
    view.value = 'home'
    await nextTick()
    await vi.advanceTimersByTimeAsync(0)
    expect(saved.value.sequence).toBe(4)
    expect(busy.value).toBe(false)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

it.each([true, false])('resumes the server account on direct entry with auto-connect %s', enabled => {
  settings.shouldAutoConnect = enabled
  restore.mockClear()
  const game = { saved: ref(), view: ref('home'), busy: ref(false), saves: ref(), environment: ref() }
  const wrapper = mount({
    setup: () => useCloudSync(game as unknown as Parameters<typeof useCloudSync>[0], false),
    template: '<span />',
  })
  try {
    if (enabled) expect(restore).toHaveBeenCalledWith('https://game.example')
    else expect(restore).not.toHaveBeenCalled()
  } finally {
    settings.shouldAutoConnect = false
    wrapper.unmount()
  }
})
