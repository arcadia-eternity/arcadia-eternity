import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { checkpointFor, newProfile, type ExpeditionContent } from '@arcadia-eternity/expedition'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import CloudArchive from '../CloudArchive.vue'
import { parseSaveFile } from '../saveFile'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAccount: true }) }))

const content = { revision: 'test', find: () => undefined } as unknown as ExpeditionContent
const owner = { platform: 'toy', account: toyGuest } as const
const local = checkpointFor(content, owner, 3, { profile: newProfile('test'), run: null, attempts: 0 })

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function openArchive(writeText?: (text: string) => Promise<void>, save = local) {
  vi.stubEnv('MODE', save.owner.platform === 'toy' ? 'expedition-toy' : 'test')
  vi.stubGlobal('navigator', { clipboard: writeText && { writeText } })
  const store = { owner: save.owner, read: vi.fn(), compareAndSet: vi.fn() }
  const view = mount(CloudArchive, {
    props: { content, local: save, store, status: '', disabled: false },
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
  return { view, click, store }
}

it.each(['saved', 'stale', 'quota'])('pauses automatic sync before replacing a Lamp save (%s)', async outcome => {
  const previous = JSON.stringify({ revision: 2 })
  let binding = previous
  vi.stubGlobal('localStorage', {
    getItem: () => binding,
    setItem: (_key: string, value: string) => {
      if (outcome === 'quota') throw new Error('full')
      binding = value
    },
  })
  const current = checkpointFor(content, { platform: 'lamp', account: 'test' }, 7, { ...local.campaign, attempts: 1 })
  const { view, click, store } = await openArchive(undefined, current)
  const input = view.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [{ text: async () => JSON.stringify(local) }] })
  await input.trigger('change')
  await flushPromises()
  let atWrite
  store.compareAndSet.mockImplementation(async () => {
    atWrite = JSON.parse(binding)
    return outcome === 'saved'
  })
  await click('确认导入')
  await flushPromises()
  if (outcome === 'quota') {
    expect(store.compareAndSet).not.toHaveBeenCalled()
    expect(view.text()).toContain('无法暂停自动同步')
  } else {
    expect(atWrite).toMatchObject({ rollback: true })
    expect(store.compareAndSet).toHaveBeenCalledWith(7, expect.objectContaining({ owner: current.owner }), 'download')
  }
  if (outcome === 'saved') {
    expect(JSON.parse(binding)).toMatchObject({ rollback: true })
    expect(view.emitted('restored')).toHaveLength(1)
  } else {
    expect(binding).toBe(previous)
    expect(view.emitted('restored')).toBeUndefined()
  }
})

it('identifies an unavailable egg before offering to replace local progress', async () => {
  const { view, store } = await openArchive()
  const damaged = structuredClone(local)
  damaged.campaign.profile.serial = 7
  damaged.campaign.profile.eggs = [{ serial: 6, source: 'candy', tier: 'common', target: 'absent', remaining: 1 }]
  const input = view.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [{ text: async () => JSON.stringify(damaged) }] })
  await input.trigger('change')
  await flushPromises()
  expect(view.text()).toContain('精元蛋 #7 在当前版本无法孵化')
  expect(view.text()).not.toContain('确认导入')
  expect(store.compareAndSet).not.toHaveBeenCalled()
  expect(view.emitted('restored')).toBeUndefined()
})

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
