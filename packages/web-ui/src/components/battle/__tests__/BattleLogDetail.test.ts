import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { BattleMessageType } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import BattleLogDetail from '../BattleLogDetail.vue'

vi.mock('i18next', () => ({
  default: { on: vi.fn(), t: (key: string) => (key === 'skill_erduanfengren.name' ? '二段风刃' : key) },
}))

function message(type: BattleMessageType, data: unknown, receivedAt: number) {
  return { type, data, receivedAt, stateDelta: {} } as unknown as TimestampedBattleMessage
}

beforeEach(() => {
  setActivePinia(createPinia())
  const store = useBattleStore()
  store.log = [
    message(BattleMessageType.BattleStart, {}, 1),
    message(BattleMessageType.TurnStart, { turn: 1 }, 2),
    message(
      BattleMessageType.Damage,
      { target: 'pet_a', damage: 40, damageType: 'Physical', currentHp: 60, maxHp: 100, effectiveness: 1 },
      3,
    ),
    message(BattleMessageType.TurnStart, { turn: 2 }, 4),
    message(BattleMessageType.RageChange, { pet: 'pet_a', before: 10, after: 25, reason: 'round-recover' }, 5),
  ]
})

it('groups every battle message by turn and closes on escape', async () => {
  const wrapper = mount(BattleLogDetail, { attachTo: document.body })
  const headings = wrapper.findAll('.battle-log-detail__turn h3').map(node => node.text())
  expect(headings).toEqual(['第 1 回合', '第 2 回合'])
  expect(wrapper.text()).toContain('pet_a 受到 40 点 物理伤害')
  expect(wrapper.text()).toContain('pet_a 怒气 10 → 25 (回合恢复)')
  expect(wrapper.text()).not.toContain('对战开始')

  await wrapper.get('[aria-pressed="false"]').trigger('click')
  expect(wrapper.findAll('.battle-log-detail__turn h3').map(node => node.text())[0]).toBe('开场')

  await wrapper.get('input[type="search"]').setValue('怒气')
  expect(wrapper.findAll('.battle-log-detail__entry')).toHaveLength(1)

  await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
  expect(wrapper.emitted('close')).toHaveLength(1)
  wrapper.unmount()
})

it('shows the named skill and target for each cast even when the skill is not equipped', () => {
  const store = useBattleStore()
  const cast = { user: '卡多斯', target: 'opponent', skill: 'skill:42', baseSkill: 'skill_erduanfengren' }
  store.log = [
    message(BattleMessageType.TurnStart, { turn: 1 }, 1),
    message(BattleMessageType.SkillUse, { ...cast, rage: 20 }, 2),
    message(BattleMessageType.SkillUse, { ...cast, rage: 0 }, 3),
  ]

  const wrapper = mount(BattleLogDetail)
  expect(wrapper.text()).toContain('卡多斯 使用 二段风刃 (消耗20怒气) → 对手')
  expect(wrapper.text()).toContain('卡多斯 使用 二段风刃 (消耗0怒气) → 对手')
  wrapper.unmount()
})

it('renders raw payloads only while the corresponding entry is expanded', async () => {
  const wrapper = mount(BattleLogDetail)
  const hit = wrapper.get('details[data-log-type="DAMAGE"]')
  const details = hit.element as HTMLDetailsElement
  expect(wrapper.find('pre').exists()).toBe(false)
  details.open = true
  await hit.trigger('toggle')
  expect(wrapper.findAll('pre')).toHaveLength(1)
  expect(JSON.parse(hit.get('pre').text())).toMatchObject({ damage: 40, target: 'pet_a' })
  await wrapper.get('input[type="search"]').setValue('怒气')
  expect(wrapper.find('pre').exists()).toBe(false)
  await wrapper.get('input[type="search"]').setValue('')
  const reopened = wrapper.get('details[data-log-type="DAMAGE"]')
  expect(reopened.get('pre').text()).toContain('pet_a')
  const entry = reopened.element as HTMLDetailsElement
  entry.open = false
  await reopened.trigger('toggle')
  expect(wrapper.find('pre').exists()).toBe(false)
  wrapper.unmount()
})
