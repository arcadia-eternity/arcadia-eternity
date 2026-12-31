import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import { BattleMessageType as Message } from '@arcadia-eternity/const'
import { battleLogPlayerName } from '@/composition/useBattleLogFormatter'
import { useBattleStore } from '@/stores/battle'
import { useGameSettingStore } from '@/stores/gameSetting'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import BattleLogPanel from '../BattleLogPanel.vue'

vi.mock('i18next', () => ({
  default: { on: vi.fn(), t: (key: string) => key.replace('.name', '') },
}))

function message(type: Message, sequenceId: number, data: unknown) {
  return { type, data, sequenceId, receivedAt: sequenceId, stateDelta: {} } as unknown as TimestampedBattleMessage
}

beforeEach(() => {
  setActivePinia(createPinia())
  useGameSettingStore().visibleLogTypes = new Set([
    Message.TurnStart,
    Message.SkillUse,
    Message.Damage,
    Message.BattleEnd,
  ])
})

it('pairs hits across batches and skill casts, then reapplies filters to the entire log', async () => {
  const store = useBattleStore()
  store.log = Array.from({ length: 63 }, (_, i) => message(Message.TurnStart, i, { turn: i + 1 }))
  const wrapper = mount(BattleLogPanel)
  store.log.push(message(Message.SkillUse, 63, { user: '甲', baseSkill: '气力' }))
  await nextTick()
  store.log.push(message(Message.SkillUse, 64, { user: '乙', baseSkill: '佯攻' }), message(Message.MarkUpdate, 65, {}))
  await nextTick()
  store.log.push(message(Message.Damage, 66, { target: '丙', damage: 10, damageType: 'Physical', skillSequenceId: 63 }))
  await nextTick()
  const rows = () => wrapper.findAll('.battle-log-entry').map(node => node.text())
  expect(rows()).toHaveLength(66)
  expect(rows().slice(-3)).toEqual(['甲 使用 气力', '乙 使用 佯攻', '甲 使用 气力 → 丙 −10 HP'])
  useGameSettingStore().visibleLogTypes.delete(Message.SkillUse)
  await nextTick()
  expect(rows()).toHaveLength(64)
  expect(rows().at(-1)).toBe('丙 −10 HP')
  expect(wrapper.get('.battle-log__count').text()).toBe('64 条')
  wrapper.unmount()
})

it('keeps a compact outcome through turn changes and resets on replay seeks and new battles', async () => {
  const store = useBattleStore()
  store.playerId = 'local'
  const name = ref('甲')
  const wrapper = mount(BattleLogPanel, {
    props: { compact: true },
    global: { provide: { [battleLogPlayerName]: name } },
  })
  store.log.push(message(Message.TurnStart, 1, { turn: 1 }))
  await nextTick()
  expect(wrapper.text()).toBe('第 1 回合')
  store.log.push(
    message(Message.SkillUse, 2, { user: '甲', baseSkill: '气力' }),
    message(Message.TurnStart, 3, { turn: 2 }),
  )
  await nextTick()
  expect(wrapper.text()).toBe('甲 使用 气力')
  store.log.splice(0, store.log.length, message(Message.TurnStart, 1, { turn: 1 }))
  await nextTick()
  expect(wrapper.text()).toBe('第 1 回合')
  store.log.splice(0, 1, message(Message.BattleEnd, 8, { winner: 'local' }))
  await nextTick()
  expect(wrapper.text()).toContain('胜利者：甲')
  name.value = '乙'
  await nextTick()
  expect(wrapper.text()).toContain('胜利者：乙')
  await wrapper.setProps({ compact: false })
  expect(wrapper.get('.battle-log-entry').text()).toContain('胜利者：乙')
  store.log.splice(0)
  await nextTick()
  expect(wrapper.text()).toContain('等待战斗开始')
  expect(wrapper.findAll('.battle-log-entry')).toHaveLength(0)
  wrapper.unmount()
})
