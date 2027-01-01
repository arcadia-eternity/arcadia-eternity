import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import type { ArcadiaDesktopApi } from '@/types/desktop'
import VersionInfo from '../VersionInfo.vue'

const { getDesktopApi } = vi.hoisted(() => ({
  getDesktopApi: vi.fn<() => Partial<ArcadiaDesktopApi> | null>(),
}))
vi.mock('@/utils/env', () => ({ getDesktopApi, isDesktop: true }))
vi.mock('element-plus', () => ({ ElMessage: { info: vi.fn(), error: vi.fn() }, ElMessageBox: {} }))

afterEach(() => vi.resetAllMocks())

async function mountVersionInfo(updateMethods: Partial<ArcadiaDesktopApi>) {
  getDesktopApi.mockReturnValue({ getAppVersion: async () => '1.2.3', ...updateMethods })
  const wrapper = mount(VersionInfo, {
    global: {
      stubs: {
        SeerDialog: { template: '<div><slot /></div>' },
      },
    },
  })
  await wrapper.get('.version-simple').trigger('click')
  return wrapper
}

it('offers a platform-neutral download fallback when only manual update is available', async () => {
  const openManualUpdate = vi.fn().mockResolvedValue(undefined)
  const wrapper = await mountVersionInfo({ openManualUpdate })
  const { autoCheckForUpdates } = await import('@/utils/version')
  await autoCheckForUpdates()
  expect(openManualUpdate).not.toHaveBeenCalled()

  expect(wrapper.text()).not.toContain('检查客户端更新')
  const button = wrapper.get('.version-details button')
  expect(button.text()).toBe('打开客户端下载页面')
  await button.trigger('click')
  await flushPromises()
  expect(openManualUpdate).toHaveBeenCalledOnce()
  wrapper.unmount()
})

it('offers the updater check on platforms with automatic updates', async () => {
  const checkForUpdates = vi.fn().mockResolvedValue({ hasUpdate: false })
  const wrapper = await mountVersionInfo({ checkForUpdates })
  expect(wrapper.text()).not.toContain('下载 macOS 更新（DMG）')
  const button = wrapper.get('.version-details button')
  expect(button.text()).toBe('检查客户端更新')
  await button.trigger('click')
  await flushPromises()
  expect(checkForUpdates).toHaveBeenCalledOnce()
  expect(wrapper.get('[role=status]').text()).toBe('当前已是最新版本')
  wrapper.unmount()
})

it('checks for updates on manual-install platforms as well', async () => {
  const checkForUpdates = vi.fn().mockResolvedValue({ hasUpdate: false })
  const openManualUpdate = vi.fn()
  const wrapper = await mountVersionInfo({ checkForUpdates, openManualUpdate, bundledOfficialMedia: true })
  expect(wrapper.text()).not.toContain('macOS')
  await wrapper.get('.version-details button').trigger('click')
  await flushPromises()
  expect(checkForUpdates).toHaveBeenCalledOnce()
  expect(openManualUpdate).not.toHaveBeenCalled()
  wrapper.unmount()
})
