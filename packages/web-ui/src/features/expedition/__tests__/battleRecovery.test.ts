import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import type { BattleWorkerStatus } from '@arcadia-eternity/battle/sandbox'
import BattleRecovery from '../BattleRecovery.vue'

function observe() {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const status: BattleWorkerStatus = { id: 1, state: 'active' }
  const worker = { heartbeatReplies: 0, status: vi.fn(() => status) }
  const view = mount(BattleRecovery, { props: { worker } })
  const hide = (value: boolean) => {
    hidden.mockReturnValue(value)
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const advance = async (ms: number) => {
    vi.advanceTimersByTime(ms)
    await nextTick()
  }
  return { view, worker, hide, advance }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('offers a restart only after prolonged foreground silence and requires confirmation', async () => {
  const { view, hide, advance } = observe()
  try {
    await advance(6_000)
    hide(true)
    await advance(120_000)
    hide(false)
    await advance(8_000)
    expect(view.find('[role="alert"]').exists()).toBe(false)
    await advance(1_000)
    expect(view.text()).toContain('战斗暂未响应')
    await view.get('button:last-child').trigger('click')
    expect(view.text()).toContain('需要重打')
    await view.get('button:first-of-type').trigger('click')
    expect(view.find('button').exists()).toBe(false)
    await advance(60_000)
    await view.get('button:last-child').trigger('click')
    expect(view.emitted('reload')).toBeUndefined()
    await view.get('button:last-child').trigger('click')
    expect(view.emitted('reload')).toHaveLength(1)
  } finally {
    view.unmount()
  }
})

it('drops a stale confirmation on a late reply and leaves explicit failures to the host', async () => {
  const { view, worker, advance, hide } = observe()
  try {
    await advance(15_000)
    await view.get('button:last-child').trigger('click')
    worker.heartbeatReplies++
    await view.get('button:last-child').trigger('click')
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.emitted('reload')).toBeUndefined()
    await advance(14_000)
    worker.heartbeatReplies++
    await advance(2_000)
    expect(view.find('button').exists()).toBe(false)
    worker.status.mockReturnValue({ id: 1, state: 'faulted', fault: 'closed' })
    await advance(60_000)
    expect(view.find('button').exists()).toBe(false)
  } finally {
    view.unmount()
  }
  worker.status.mockClear()
  hide(true)
  await advance(60_000)
  expect(worker.status).not.toHaveBeenCalled()
})
