import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import InstallProgress from '../InstallProgress.vue'
import { automaticInstallation, automaticProgress } from '../installProgress'
import { waitForEnvironmentApply } from '../waitForEnvironmentApply'

it('shows measured bytes without a percentage until the total is known', async () => {
  const page = mount(InstallProgress, { props: { value: { stage: 'acquiring', bytes: 2048 } } })
  expect(page.text()).toContain('2 KiB')
  expect(page.get('progress').attributes('value')).toBeUndefined()
  await page.setProps({ value: { stage: 'acquiring', bytes: 2048, totalBytes: 4096 } })
  expect(page.get('progress').element.position).toBe(0.5)
  expect(page.text()).toContain('2 KiB / 4 KiB')
  await page.setProps({ value: { stage: 'checking', completed: 0, total: 3 } })
  expect(page.get('progress').element.position).toBe(0)
  expect(page.text()).toContain('0 / 3')
  await page.setProps({ value: undefined })
  expect(page.find('progress').exists()).toBe(false)
  page.unmount()
})

it('keeps the remaining startup operation visible when another finishes', () => {
  const first = automaticInstallation({ stage: 'checking' })
  const second = automaticInstallation({ stage: 'preparing' })
  first({ stage: 'acquiring' })
  expect(automaticProgress.value?.stage).toBe('preparing')
  second()
  expect(automaticProgress.value?.stage).toBe('acquiring')
  first()
  expect(automaticProgress.value).toBeUndefined()
})

it('reports queue and task progress, then surfaces cancellation without a success message', async () => {
  vi.useFakeTimers()
  try {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ status: 'queued' })
      .mockResolvedValueOnce({ status: 'running', progress: { stage: 'acquiring', completed: 1, total: 2 } })
      .mockResolvedValueOnce({ status: 'cancelled' })
    const report = vi.fn()
    const done = expect(waitForEnvironmentApply(read, () => true, report)).rejects.toThrow('操作已取消')
    await vi.runAllTimersAsync()
    await done
    expect(report.mock.calls).toEqual([[{ stage: 'queued' }], [{ stage: 'acquiring', completed: 1, total: 2 }]])
  } finally {
    vi.useRealTimers()
  }
})
