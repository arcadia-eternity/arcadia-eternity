import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { readCredits } from '../support'
import ToyCharge from '../ToyCharge.vue'

afterEach(() => {
  Reflect.deleteProperty(window, 'toy')
})

it('keeps the spreadsheet order, skips empty and multi-column rows and deduplicates each list', () => {
  expect(readCredits('\ufeff# 赞助名单\r\n 乙 \r\n\r\n甲\n乙\n丙\t备注\n# 特别感谢\n甲\n测试 伙伴')).toEqual({
    sponsors: ['乙', '甲'],
    thanks: ['甲', '测试 伙伴'],
  })
})

it('does not probe or open the cashier before a tier is configured', async () => {
  const sdk = { isSupport: vi.fn(), openChargePanel: vi.fn() }
  Object.assign(window, { toy: sdk })
  const view = mount(ToyCharge, { props: { minPrice: null } })
  expect(view.get('button').element.disabled).toBe(true)
  await view.get('button').trigger('click')
  expect(sdk.isSupport).not.toHaveBeenCalled()
  expect(sdk.openChargePanel).not.toHaveBeenCalled()
})

it('keeps the cashier disabled on unsupported hosts', async () => {
  Object.assign(window, { toy: { isSupport: async () => false, openChargePanel: vi.fn() } })
  const view = mount(ToyCharge, { props: { minPrice: 600 } })
  await flushPromises()
  expect(view.get('button').element.disabled).toBe(true)
  expect(view.get('[role="status"]').text()).toContain('暂不可用')
})

it('opens in the click gesture, prevents double clicks and lets the user retry a failed launch', async () => {
  const sdk = { isSupport: vi.fn().mockResolvedValue(true), openChargePanel: vi.fn().mockRejectedValueOnce(Error()) }
  Object.assign(window, { toy: sdk })
  const view = mount(ToyCharge, { props: { minPrice: 600 } })
  await flushPromises()
  expect(sdk.isSupport).toHaveBeenCalledWith('openChargePanel')
  expect(sdk.openChargePanel).not.toHaveBeenCalled()
  const button = view.get('button').element
  button.click()
  button.click()
  expect(sdk.openChargePanel).toHaveBeenCalledExactlyOnceWith({ minPrice: 600 })
  await flushPromises()
  expect(view.get('[role="status"]').text()).toContain('重试')
  button.click()
  await flushPromises()
  expect(sdk.openChargePanel).toHaveBeenCalledTimes(2)
  expect(view.find('[role="status"]').exists()).toBe(false)
  expect(button.disabled).toBe(false)
})
