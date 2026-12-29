import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import MediaCacheTransfer from '../MediaCacheTransfer.vue'
import * as media from '@/services/mediaLoader'

const confirm = vi.hoisted(() => vi.fn())
vi.mock('element-plus', async importOriginal => ({
  ...(await importOriginal<typeof import('element-plus')>()),
  ElMessageBox: { confirm },
}))

it('keeps active media visible and requires confirmation for individual browser cache removals', async ({
  onTestFinished,
}) => {
  vi.stubGlobal('caches', {})
  const old = JSON.stringify(['https://cdn.test', 'ranked', 'previous'])
  const list = vi
    .spyOn(media, 'listBrowserMediaCaches')
    .mockResolvedValue(
      [media.mediaEnvironment().scope, old, 'shared'].map(scope => ({ scope, files: 2, bytes: 1048576 })),
    )
  const clear = vi.spyOn(media, 'clearMediaCache').mockResolvedValue()
  confirm.mockRejectedValueOnce('cancel').mockResolvedValue('confirm')
  const wrapper = mount(MediaCacheTransfer, {
    global: {
      stubs: { ElDialog: { props: ['modelValue'], template: '<section v-if="modelValue"><slot /></section>' } },
    },
  })
  onTestFinished(() => {
    wrapper.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  expect(list).not.toHaveBeenCalled()
  await wrapper
    .findAll('button')
    .find(button => button.text() === '缓存用量')!
    .trigger('click')
  await flushPromises()
  const [active, previous, shared] = wrapper.findAll('li')
  expect(active!.find('button').exists()).toBe(false)
  expect(previous!.text()).toContain('ranked · previous')
  expect(shared!.text()).toContain('共享缓存')
  expect(shared!.text()).toContain('1 MiB')
  await previous!.get('button').trigger('click')
  await flushPromises()
  expect(clear).not.toHaveBeenCalled()
  await shared!.get('button').trigger('click')
  await flushPromises()
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(clear).toHaveBeenCalledExactlyOnceWith('shared')
  expect(wrapper.text()).not.toContain('共享缓存')
  expect(wrapper.text()).toContain('ranked · previous')
})
