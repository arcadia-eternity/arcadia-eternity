import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import LocalBattleReports from '@/components/battleReport/LocalBattleReports.vue'
import { useBattleReportStore } from '@/stores/battleReport'
import type { BattleRecord } from '@/types/localBattleRecord'
import { LocalBattleReportManager as reports } from '../localBattleReport'

const confirm = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('element-plus', async importOriginal => ({
  ...(await importOriginal<typeof import('element-plus')>()),
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm },
}))

const key = 'local_battle_reports'
const date = '2026-01-01T00:00:00.000Z'

function record(id: string): BattleRecord {
  return {
    id,
    player_a_id: 'a',
    player_b_id: 'b',
    player_a_name: '甲',
    player_b_name: '乙',
    started_at: date,
    ended_at: date,
    duration_seconds: 0,
    winner_id: 'a',
    battle_result: 'player_a_wins',
    end_reason: 'surrender',
    battle_messages: [],
    final_state: {},
    metadata: {},
    created_at: date,
  }
}
function report(id: string) {
  return { id, name: '录像' + id, battleRecord: record(id), savedAt: date }
}
function file(id: string) {
  return new File([JSON.stringify(report(id))], 'report.json')
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.clearAllMocks()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('starts with a missing key, updates the same battle in place and evicts only the oldest on the 51st battle', () => {
  expect(reports.readReports()).toEqual({ status: 'ready', reports: [] })
  for (let index = 1; index <= 50; index++) expect(reports.saveReport(record(String(index)))).toBe(true)
  const first = reports.getLocalReports().at(-1)!
  expect(first.battleRecord.id).toBe('1')
  expect(reports.saveReport(record('1'), '更新')).toBe(true)
  expect(reports.saveReport(record('51'))).toBe(true)
  const saved = reports.getLocalReports()
  expect(saved).toHaveLength(50)
  expect(saved[0].battleRecord.id).toBe('51')
  expect(saved[1]).toMatchObject({ id: first.id, name: '更新' })
  expect(saved.some(r => r.battleRecord.id === '2')).toBe(false)
})

it('refreshes the list and statistics on import without replacing a battle on repeat selection', async () => {
  const store = useBattleReportStore()
  store.loadLocalBattleReports()
  expect(store.statistics.total).toBe(0)
  expect(await store.importLocalBattleReport(new File(['{'], 'report.json'))).toBe(false)
  expect(ElMessage.error).toHaveBeenCalledWith('战报文件格式不正确')
  expect(await store.importLocalBattleReport(file('one'))).toBe(true)
  expect(store.statistics.total).toBe(1)
  const first = store.localBattleReports[0]
  expect(first.id).not.toBe('one')
  expect(await store.importLocalBattleReport(file('one'))).toBe(false)
  expect(store.localBattleReports).toEqual([first])
  expect(await store.importLocalBattleReport(file('two'))).toBe(true)
  expect(store.statistics.total).toBe(2)
  expect(store.deleteLocalBattleReport(first.id)).toBe(true)
  expect(store.statistics.total).toBe(1)
})

it.each(['', JSON.stringify([report('old')]).slice(0, -1), '{}', 'null', '[{}]', '[null]'])(
  'preserves damaged storage until explicit reset (case %#)',
  async raw => {
    localStorage.setItem(key, raw)
    expect(reports.readReports()).toEqual({ status: 'corrupt', raw })
    expect(reports.saveReport(record('next'))).toBe(false)
    expect(await reports.importReport(file('next'))).toBe(false)
    expect(reports.deleteReport('old')).toBe(false)
    expect(reports.clearAllReports()).toBe(false)
    expect(localStorage.getItem(key)).toBe(raw)
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(reports.clearAllReports(raw)).toBe(true)
    expect(localStorage.getItem(key)).toBeNull()
    expect(reports.saveReport(record('next'))).toBe(true)
  },
)

it('exports the damaged original and does not reset a repaired value after confirmation', async () => {
  const raw = '  [{"战报":\n'
  localStorage.setItem(key, raw)
  const store = useBattleReportStore()
  store.loadLocalBattleReports()
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:reports')
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  store.exportRawReports()
  expect(click).toHaveBeenCalledOnce()
  expect(await createObjectURL.mock.calls[0][0].text()).toBe(raw)
  expect(localStorage.getItem(key)).toBe(raw)
  const repaired = JSON.stringify([report('old')])
  localStorage.setItem(key, repaired)
  expect(store.clearAllLocalBattleReports(raw)).toBe(false)
  expect(localStorage.getItem(key)).toBe(repaired)
  expect(store.statistics.total).toBe(1)
})

it('requires confirmation to clear damaged reports and restores both local file pickers', async () => {
  localStorage.setItem(key, '[')
  const page = mount(LocalBattleReports, { global: { plugins: [ElementPlus, createPinia()] } })
  const button = (label: string) => page.findAll('button').find(item => item.text() === label)!
  try {
    await flushPromises()
    expect(page.get('[role=alert]').text()).toContain('本地战报已损坏')
    expect(page.find('input[type=file]').exists()).toBe(false)
    confirm.mockRejectedValueOnce('cancel').mockResolvedValueOnce('confirm')
    await button('清空所有').trigger('click')
    await flushPromises()
    expect(localStorage.getItem(key)).toBe('[')
    await button('清空所有').trigger('click')
    await flushPromises()
    expect(localStorage.getItem(key)).toBeNull()
    const input = page.get<HTMLInputElement>('input[type=file]')
    const choose = vi.spyOn(input.element, 'click')
    await button('导入战报文件').trigger('click')
    await button('导入战报').trigger('click')
    expect(choose).toHaveBeenCalledTimes(2)
    Object.defineProperty(input.element, 'files', { value: [file('new')] })
    await input.trigger('change')
    await flushPromises()
    expect(page.get('.report-card').text()).toContain('录像new')
    expect(page.get('label[for="report-count"]').text()).toContain('2%')
  } finally {
    page.unmount()
  }
})

it('blocks changes when reads fail even if storage still accepts writes', async () => {
  const old = JSON.stringify([report('old')])
  localStorage.setItem(key, old)
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Access denied', 'SecurityError')
  })
  expect(reports.readReports()).toEqual({ status: 'unavailable' })
  expect(reports.saveReport(record('new'))).toBe(false)
  expect(await reports.importReport(file('new'))).toBe(false)
  expect(reports.clearAllReports()).toBe(false)
  read.mockRestore()
  expect(localStorage.getItem(key)).toBe(old)
})

it('never announces a successful write if storage runs out of space', async () => {
  const old = JSON.stringify([report('old')])
  localStorage.setItem(key, old)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  })
  expect(reports.saveReport(record('old'))).toBe(false)
  expect(reports.saveReport(record('new'))).toBe(false)
  expect(await reports.importReport(file('new'))).toBe(false)
  expect(ElMessage.success).not.toHaveBeenCalled()
  expect(ElMessage.error).toHaveBeenCalledTimes(3)
  expect(localStorage.getItem(key)).toBe(old)
})
