import { Blob as NodeBlob } from 'node:buffer'
import { gzipSync } from 'node:zlib'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { checkpointFor, newProfile, type ExpeditionContent } from '@arcadia-eternity/expedition'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import { testDevice } from '../../../../../expedition/test/localStore'
import CloudArchive from '../CloudArchive.vue'
import type { CloudSlot } from '../cloud'
import * as adapters from '../cloudAdapters'
import { parseSaveFile } from '../saveFile'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAccount: true }) }))

const content = { revision: 'test', find: () => undefined } as unknown as ExpeditionContent
const owner = { platform: 'toy', account: toyGuest } as const
const local = checkpointFor(content, owner, 3, { profile: newProfile('test'), run: null, attempts: 0 })

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function openArchive(writeText?: (text: string) => Promise<void>, save = local) {
  vi.stubEnv('MODE', save.owner.platform === 'toy' ? 'expedition-toy' : 'test')
  vi.stubGlobal('navigator', { clipboard: writeText && { writeText } })
  const device = testDevice(save.owner)()
  for (let sequence = 0; sequence <= save.sequence; sequence++) {
    await device.compareAndSet(sequence ? sequence - 1 : null, { ...save, sequence })
  }
  const store = { ...device, readSync: vi.fn(device.readSync), compareAndSet: vi.fn(device.compareAndSet) }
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

it('allows a damaged cloud checkpoint to be replaced only after explicit upload confirmation', async () => {
  vi.stubGlobal('Blob', NodeBlob)
  const current = checkpointFor(content, { platform: 'lamp', account: 'local' }, 3, local.campaign)
  const account = { platform: 'lamp', account: 'cloud' } as const
  const damaged = { ...current, owner: account, sequence: 0, campaign: { ...current.campaign, profile: null } }
  const payload = 'lamp1.' + gzipSync(JSON.stringify(damaged)).toString('base64')
  const record = { revision: 4, updatedAt: 1, payload }
  const write = vi.fn<CloudSlot['write']>().mockResolvedValue(undefined)
  vi.spyOn(adapters, 'lampCloud').mockReturnValueOnce({ owner: account, check() {}, read: async () => record, write })

  const { view, click, store } = await openArchive(undefined, current)
  await vi.waitFor(() => expect(view.text()).not.toContain('同步中…'))
  expect(view.text()).toContain('无法读取云端存档')
  expect(view.findAll('button').find(button => button.text() === '恢复到本机')?.element.disabled).toBe(true)
  await click('存入云端')
  expect(view.text()).toContain('将覆盖云端')
  expect(write).not.toHaveBeenCalled()
  await click('确认上传')
  await vi.waitFor(() => expect(view.text()).toContain('已存入云端'))
  expect(write).toHaveBeenCalledExactlyOnceWith(record, expect.stringMatching(/^lamp1\./), expect.any(Function), false)
  expect(await store.read()).toEqual(current)
})

it.each(['saved', 'stale', 'quota', 'unavailable'])('pauses sync atomically with a Lamp import (%s)', async outcome => {
  const current = checkpointFor(content, { platform: 'lamp', account: 'test' }, 7, { ...local.campaign, attempts: 1 })
  const { view, click, store } = await openArchive(undefined, current)
  const previous = await store.readSync()
  store.readSync.mockClear()
  const input = view.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [{ text: async () => JSON.stringify(local) }] })
  await input.trigger('change')
  await flushPromises()
  if (outcome === 'stale') store.compareAndSet.mockResolvedValueOnce(false)
  if (outcome === 'quota') store.compareAndSet.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  if (outcome === 'unavailable') store.readSync.mockRejectedValueOnce(Error('unavailable'))
  await click('确认导入')
  await vi.waitFor(() => expect(view.text()).not.toContain('同步中…'))
  expect(store.readSync).toHaveBeenCalled()
  if (outcome === 'unavailable') {
    expect(store.compareAndSet).not.toHaveBeenCalled()
  } else {
    expect(store.compareAndSet).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ owner: current.owner, sequence: 8, campaign: local.campaign }),
      'download',
      { expected: previous, next: expect.any(String) },
    )
    expect(JSON.parse(store.compareAndSet.mock.calls[0][3]!.next)).toMatchObject({ version: 2, rollback: true })
  }
  if (outcome === 'saved') {
    expect(JSON.parse((await store.readSync())!)).toMatchObject({ version: 2, rollback: true })
    expect(await store.read()).toMatchObject({ campaign: local.campaign, sequence: 8 })
    expect(view.text()).toContain('自动同步已暂停')
    expect(view.emitted('restored')).toHaveLength(1)
  } else {
    expect(await store.readSync()).toBe(previous)
    expect(await store.read()).toEqual(current)
    expect(view.text()).toMatch(/本机进度已变化|本机进度已保留/)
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

it('previews clipboard saves before replacing local progress', async () => {
  const { view, click, store } = await openArchive()
  const campaign = { ...local.campaign, attempts: 9 }
  const readText = vi.fn().mockResolvedValue(JSON.stringify({ ...local, campaign }))
  vi.stubGlobal('navigator', { clipboard: { readText } })
  await click('从剪贴板导入')
  await flushPromises()
  expect(view.text()).toContain('将替换本机进度')
  await click('取消')
  expect(store.compareAndSet).not.toHaveBeenCalled()
  await click('从剪贴板导入')
  await flushPromises()
  await click('确认导入')
  await flushPromises()
  expect(await store.read()).toMatchObject({ campaign, sequence: 4 })
  expect(view.emitted('restored')).toHaveLength(1)
})

it('allows manual paste and correction when clipboard reading is denied', async () => {
  const { view, click, store } = await openArchive()
  vi.stubGlobal('navigator', { clipboard: { readText: vi.fn().mockRejectedValue(new Error()) } })
  await click('从剪贴板导入')
  await flushPromises()
  const field = view.get('textarea')
  await field.setValue('invalid')
  await click('导入存档')
  expect(view.text()).toContain('存档文本无效')
  expect(store.compareAndSet).not.toHaveBeenCalled()
  await field.setValue(JSON.stringify(local))
  await click('导入存档')
  expect(view.text()).toContain('确认导入')
  expect(view.find('textarea').exists()).toBe(false)
})

it('ignores clipboard reads completed after reopening', async () => {
  const { view, click } = await openArchive()
  const pending = Promise.withResolvers<string>()
  vi.stubGlobal('navigator', { clipboard: { readText: () => pending.promise } })
  await click('从剪贴板导入')
  await click('关闭')
  await view.get('button[aria-label="云存档"]').trigger('click')
  pending.resolve(JSON.stringify(local))
  await flushPromises()
  expect(view.text()).not.toContain('确认导入')
})
