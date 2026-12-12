import { afterEach, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import { automaticProgress } from '@/features/content/installProgress'
import { checkForUpdates } from '../version'

vi.mock('../env', () => ({ isDesktop: true, getDesktopApi: () => window.arcadiaDesktop }))
vi.mock('element-plus', () => ({
  ElMessageBox: { confirm: vi.fn().mockResolvedValue('confirm') },
  ElMessage: { success: vi.fn(), error: vi.fn() },
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each([false, true])('reports actual update bytes and detaches after download (failure %s)', async failed => {
  const unsubscribe = vi.fn()
  const onError = vi.fn()
  let emit!: (progress: { transferred: number; total: number }) => void
  vi.stubGlobal('arcadiaDesktop', {
    checkForUpdates: async () => ({ hasUpdate: true, version: '1.2.3' }),
    downloadAndInstallUpdate: vi.fn(),
    onUpdateProgress: (callback: typeof emit) => {
      emit = callback
      return unsubscribe
    },
    downloadUpdate: async () => {
      emit({ transferred: 256, total: 1024 })
      expect(automaticProgress.value).toMatchObject({ name: '1.2.3', bytes: 256, totalBytes: 1024 })
      if (failed) throw new Error('offline')
    },
  })
  await checkForUpdates({ onError })
  expect(automaticProgress.value).toBeUndefined()
  expect(unsubscribe).toHaveBeenCalledOnce()
  expect(ElMessage.error).toHaveBeenCalledTimes(failed ? 1 : 0)
  if (failed) expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'offline' }))
})
