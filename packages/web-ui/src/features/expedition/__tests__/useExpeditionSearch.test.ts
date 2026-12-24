import { effectScope } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import { useExpeditionSearch } from '../useExpeditionSearch'

vi.mock('element-plus', () => ({ ElMessage: { warning: vi.fn() } }))

function setup(mode = 'expedition-toy') {
  vi.useFakeTimers()
  vi.stubEnv('MODE', mode)
  const checkInputSafety = vi.fn().mockResolvedValue({ status: 'ok', passed: true })
  vi.stubGlobal('toy', { checkInputSafety })
  const scope = effectScope()
  const query = scope.run(useExpeditionSearch)!
  return { query, checkInputSafety, scope }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('filters immediately and sends only the settled term', async () => {
  const { query, checkInputSafety } = setup()
  query.value = '冰'
  await vi.advanceTimersByTimeAsync(500)
  query.value = '冰伊特'
  expect(query.value).toBe('冰伊特')
  await vi.advanceTimersByTimeAsync(799)
  expect(checkInputSafety).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(checkInputSafety).toHaveBeenCalledExactlyOnceWith({ text: '冰伊特' })
  expect(query.value).toBe('冰伊特')
})

it.each(['rejected', 'unavailable', 'error'])('clears the current term on %s', async status => {
  const { query, checkInputSafety } = setup()
  if (status === 'error') checkInputSafety.mockRejectedValueOnce(new Error())
  else checkInputSafety.mockResolvedValueOnce({ status, passed: false })
  query.value = '搜索'
  await vi.advanceTimersByTimeAsync(800)
  expect(query.value).toBe('')
  expect(ElMessage.warning).toHaveBeenCalledOnce()
})

it('ignores stale responses and cancels checks on clear and disposal', async () => {
  const { query, checkInputSafety, scope } = setup()
  const pending = Promise.withResolvers<unknown>()
  checkInputSafety.mockReturnValueOnce(pending.promise)
  query.value = '旧'
  await vi.advanceTimersByTimeAsync(800)
  query.value = '新'
  pending.resolve({ status: 'rejected', passed: false })
  await pending.promise
  expect(query.value).toBe('新')
  query.value = ''
  await vi.advanceTimersByTimeAsync(800)
  query.value = '离开'
  scope.stop()
  await vi.advanceTimersByTimeAsync(800)
  expect(checkInputSafety).toHaveBeenCalledOnce()
  expect(ElMessage.warning).not.toHaveBeenCalled()
})

it('keeps non-Toy searches local', async () => {
  const { query, checkInputSafety } = setup('production')
  query.value = '冰'
  await vi.advanceTimersByTimeAsync(1000)
  expect(checkInputSafety).not.toHaveBeenCalled()
})
