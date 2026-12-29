import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { watch } from 'vue'
import { ElMessage } from 'element-plus'
import { defaultData, MAX_BACKUP_BYTES, parseBackup, type Envelope } from '@arcadia-eternity/local-profile'
import { BrowserProfileStorage } from '@arcadia-eternity/local-profile/browser'
import { usePetStorageStore } from '@/stores/petStorage'
import { writeLocalData } from '../localStorage'
import {
  currentProfileData,
  exportProfileBytes,
  flushProfile,
  hasProfileOwner,
  initializeProfile,
  inspectProfile,
  profileStatus,
  readProfileFile,
  repairProfile,
  retryProfileSave,
  useTemporaryProfile,
  withProfileOwner,
} from '../profile'

vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), error: vi.fn() } }))

let persisted: Envelope
let changed: (revision: number) => void
const posted = vi.fn()
const read = vi.fn(async () => JSON.stringify(persisted))
const commit = vi.fn<BrowserProfileStorage['commit']>()
beforeAll(() => {
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = posted
      set onmessage(handler: (event: MessageEvent) => void) {
        changed = revision => handler(new MessageEvent('message', { data: { revision } }))
      }
    },
  )
  vi.spyOn(BrowserProfileStorage.prototype, 'readRaw').mockImplementation(read)
  vi.spyOn(BrowserProfileStorage.prototype, 'commit').mockImplementation(commit)
})
beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
  persisted = { version: 2, current: { revision: 1, data: defaultData() }, recovery: null }
  commit.mockImplementation(async (_expected, next) => {
    persisted = structuredClone(next)
  })
})
afterAll(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('rejects invalid UTF-8 before preview or repair and notifies other tabs after repairing on first open', async () => {
  const data = defaultData('中文�x')
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      format: 'arcadia.profile',
      version: 2,
      exportedAt: new Date().toISOString(),
      appVersion: 'test',
      data,
    }),
  )
  const file = (bytes: Uint8Array) =>
    readProfileFile({
      size: bytes.byteLength,
      arrayBuffer: async () => bytes.slice().buffer,
    } as File)
  const damaged = bytes.slice()
  const name = new TextEncoder().encode(data.profile.name)
  damaged[Buffer.from(bytes).indexOf(name) + name.length - 1] = 255
  persisted.current.data.library.currentTeamIndex = 3
  const raw = JSON.stringify(persisted)
  await initializeProfile()
  expect(profileStatus.value).toBe('blocked')
  await expect(repairProfile(await file(damaged), raw)).rejects.toMatchObject({ code: 'INVALID_BACKUP' })
  expect(commit).not.toHaveBeenCalled()
  await repairProfile(await file(bytes), raw)
  expect(posted).toHaveBeenCalledWith({ revision: persisted.current.revision })
  expect(hasProfileOwner(data.profile.id)).toBe(true)
  await expect(inspectProfile(await file(damaged))).rejects.toMatchObject({ code: 'INVALID_BACKUP' })
  expect((await inspectProfile(await file(bytes))).data.profile.name).toBe('中文�x')
  await expect(readProfileFile({ size: MAX_BACKUP_BYTES + 1 } as File)).rejects.toThrow('24 MiB')
})

it('keeps the expedition owner across same-UID edits but refuses stale library edits synchronously', async () => {
  await initializeProfile()
  const store = usePetStorageStore()
  store.loadFromLocal()
  const before = currentProfileData()
  const uid = before.profile.id
  const invalidated = vi.fn()
  const unsubscribe = watch(() => hasProfileOwner(uid), invalidated, { flush: 'sync' })
  try {
    expect(store.saveToLocal()).toBe(true)
    await flushProfile()
    expect(posted).not.toHaveBeenCalled()
    persisted.current.data.library.teams[0].name = '其他窗口'
    changed(++persisted.current.revision)
    expect(profileStatus.value).toBe('blocked')
    expect(store.canEdit).toBe(false)
    expect(await store.confirmSave(store.createNewTeam(), '新建')).toBe(false)
    expect(store.importTeam({ name: '另一队', pets: [], ruleSetId: 'test' })).toBe(false)
    expect(store.clearStorage()).toBe(false)
    expect(store.library).toEqual(before.library)
    expect(parseBackup(await exportProfileBytes()).data).toEqual(before)
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
    expect(await withProfileOwner(uid, async () => 'checkpoint')).toBe('checkpoint')
    persisted.current.data.settings.mute = true
    changed(++persisted.current.revision)
    expect(await withProfileOwner(uid, async () => false)).toBe(false)
    expect(invalidated).not.toHaveBeenCalled()
    const write = vi.fn(async () => true)
    persisted.current.data.profile.id = 'other'
    changed(++persisted.current.revision)
    await expect(withProfileOwner(uid, write)).rejects.toThrow('恢复本机档案')
    await expect(withProfileOwner('other', write)).rejects.toThrow('恢复本机档案')
    expect(write).not.toHaveBeenCalled()
    expect(hasProfileOwner(uid)).toBe(false)
    expect(invalidated).toHaveBeenCalledOnce()
  } finally {
    unsubscribe()
  }
})

it('stops a checkpoint if a missed notification hides an unreadable profile', async () => {
  await initializeProfile()
  const uid = currentProfileData().profile.id
  persisted.current.data.library.currentTeamIndex = 8
  const write = vi.fn(async () => true)
  await expect(withProfileOwner(uid, write)).rejects.toThrow('恢复本机档案')
  expect(profileStatus.value).toBe('blocked')
  expect(hasProfileOwner(uid)).toBe(false)
  expect(write).not.toHaveBeenCalled()
})

it('rejects a restore preview when an unseen account switch replaced the active snapshot', async () => {
  await initializeProfile()
  const previous = await exportProfileBytes()
  persisted.current = { revision: 2, data: defaultData('另一账号') }
  await expect(inspectProfile(previous)).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  expect(profileStatus.value).toBe('blocked')
  expect(commit).not.toHaveBeenCalled()
})

it('does not let a late save report success after another tab invalidates the draft', async () => {
  await initializeProfile()
  const store = usePetStorageStore()
  store.loadFromLocal()
  const saved = store.confirmSave(store.createNewTeam('未写入'), '新建')
  changed(++persisted.current.revision)
  expect(await saved).toBe(false)
  expect(ElMessage.success).not.toHaveBeenCalled()
  expect(profileStatus.value).toBe('blocked')
  expect(commit).not.toHaveBeenCalled()
  expect(parseBackup(await exportProfileBytes()).data.library.teams[1].name).toBe('未写入')
})

it('holds the success message until storage confirms, preserving quota-failed edits through export and retry', async () => {
  await initializeProfile()
  const store = usePetStorageStore()
  store.loadFromLocal()
  commit.mockRejectedValueOnce(new DOMException('Quota exceeded', 'QuotaExceededError'))
  const result = store.confirmSave(store.createNewTeam('待保存'), '新建')
  expect(ElMessage.success).not.toHaveBeenCalled()
  expect(await result).toBe(false)
  expect(ElMessage.success).not.toHaveBeenCalled()
  expect(profileStatus.value).toBe('unsaved')
  expect(persisted.current.data.library.teams).toHaveLength(1)
  expect(store.teams).toHaveLength(2)
  expect(parseBackup(await exportProfileBytes()).data.library).toEqual(store.library)
  await retryProfileSave()
  expect(profileStatus.value).toBe('saved')
  await initializeProfile()
  store.loadFromLocal()
  expect(store.teams[1].name).toBe('待保存')
  const deleted = store.confirmSave(store.deleteTeam(1), '删除')
  expect(ElMessage.success).not.toHaveBeenCalled()
  expect(await deleted).toBe(true)
  expect(ElMessage.success).toHaveBeenCalledWith('删除')
  expect(persisted.current.data.library.teams).toHaveLength(1)
})

it('allows explicitly temporary team changes without writing to the previous profile', async () => {
  await initializeProfile()
  const store = usePetStorageStore()
  store.loadFromLocal()
  changed(2)
  expect(writeLocalData('gameSetting.mute', 'true')).toBe(false)
  useTemporaryProfile()
  expect(await store.confirmSave(store.createNewTeam('临时'), '新建')).toBe(true)
  expect(commit).not.toHaveBeenCalled()
  expect(profileStatus.value).toBe('memory-only')
  expect(parseBackup(await exportProfileBytes()).data.library.teams[1].name).toBe('临时')
})
