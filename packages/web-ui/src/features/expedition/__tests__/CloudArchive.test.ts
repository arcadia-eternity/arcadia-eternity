import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { checkpointFor, newProfile, type ExpeditionContent } from '@arcadia-eternity/expedition'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import CloudArchive from '../CloudArchive.vue'
import { parseSaveFile } from '../saveFile'

vi.mock('@/stores/auth', () => ({ useAuthStore: vi.fn() }))

const content = { revision: 'test' } as ExpeditionContent
const owner = { platform: 'toy', account: toyGuest } as const
const local = checkpointFor(content, owner, 3, { profile: newProfile('test'), run: null, attempts: 0 })

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function openArchive(writeText?: (text: string) => Promise<void>) {
  vi.stubEnv('MODE', 'expedition-toy')
  vi.stubGlobal('navigator', { clipboard: writeText && { writeText } })
  const store = { owner, read: vi.fn(), compareAndSet: vi.fn() }
  const view = mount(CloudArchive, {
    props: { content, local, store, status: '', disabled: false },
    global: { stubs: { RouterLink: true } },
  })
  Object.assign(view.get('dialog').element, { showModal: vi.fn(), close: vi.fn() })
  await view.get('button[aria-label="云存档"]').trigger('click')
  await flushPromises()
  const click = (name: string) =>
    view
      .findAll('button')
      .find(button => button.text() === name)!
      .trigger('click')
  return { view, click }
}

it('copies the complete local JSON without requiring Toy cloud access', async () => {
  const write = vi.fn(async (_text: string) => {})
  const { view, click } = await openArchive(write)
  await click('复制本机存档')
  await flushPromises()
  expect(write).toHaveBeenCalledOnce()
  const text = write.mock.calls[0][0]
  expect(text).not.toContain('\n')
  expect(parseSaveFile(content, text)).toEqual({ save: local, losses: [] })
  expect(view.text()).toContain('已复制到剪贴板')
  expect(view.find('textarea').exists()).toBe(false)
})

it.each(['missing', 'denied'])('selects the full save for manual copy when clipboard access is %s', async reason => {
  const { view, click } = await openArchive(reason === 'missing' ? undefined : vi.fn().mockRejectedValue(new Error()))
  await click('复制本机存档')
  await flushPromises()
  const field = view.get('textarea').element
  expect(field.readOnly).toBe(true)
  expect(JSON.parse(field.value)).toEqual(local)
  expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length])
  expect(view.text()).not.toContain('已复制到剪贴板')
  await click('关闭')
  expect(view.find('textarea').exists()).toBe(false)
})

it('does not expose a previous save when a clipboard request fails after reopening', async () => {
  const pending = Promise.withResolvers<void>()
  const { view, click } = await openArchive(() => pending.promise)
  await click('复制本机存档')
  await click('关闭')
  await view.get('button[aria-label="云存档"]').trigger('click')
  pending.reject(new Error('denied'))
  await flushPromises()
  expect(view.find('textarea').exists()).toBe(false)
  expect(view.text()).not.toContain('已复制到剪贴板')
})
