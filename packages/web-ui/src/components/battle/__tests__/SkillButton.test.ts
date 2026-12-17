import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { Category, Element, type SkillMessage } from '@arcadia-eternity/const'
vi.mock('@/stores/battle', () => ({ useBattleStore: () => ({ opponent: null }) }))
const gameData = vi.hoisted(() => vi.fn().mockReturnValue({ loaded: false }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: gameData }))
vi.mock('@/stores/resource', () => ({ useResourceStore: () => ({}) }))
vi.mock('i18next', () => ({
  default: {
    on: vi.fn(),
    t: (key: string) =>
      ({
        'skill_test.name': '测试技能',
        'skill_test.description': '测试说明',
        'mark_shuizhengqi.name': '水蒸气',
        'mark_zhengliushui.name': '蒸馏水',
        'category.Climax': '必杀',
        'category.Physical': '物理',
        power: '威力',
        rage: '怒气',
        accuracy: '命中',
      })[key] || key,
  },
}))
import SkillButton from '../SkillButton.vue'
import BattleCommandDock from '../BattleCommandDock.vue'
import RelatedMarks from '../../dex/RelatedMarks.vue'
const skill = {
  id: 'test',
  baseId: 'skill_test',
  element: Element.Fire,
  category: Category.Physical,
  power: 125,
  rage: 30,
  accuracy: 95,
} as SkillMessage
it('shows the generated steam exchange in both the battle tooltip and the dex', () => {
  const base = resolve(import.meta.dirname, '../../../../../../packs/base/dist')
  const { effectMarkRelations } = JSON.parse(readFileSync(resolve(base, 'catalog.json'), 'utf8'))
  const { data } = JSON.parse(readFileSync(resolve(base, 'content.json'), 'utf8'))
  const byId = (rows: { id: string }[]) => Object.fromEntries(rows.map(row => [row.id, row]))
  const skillId = 'skill_zhengqihuishou'
  const store = {
    loaded: true,
    skills: { byId: byId(data.skills) },
    marks: { byId: byId(data.marks) },
    effectMarkRelations,
  }
  gameData.withImplementation(
    () => store,
    () => {
      const global = {
        stubs: {
          Tooltip: { template: '<div><slot name="trigger" /><slot /></div>' },
          MarkIcon: true,
          ContentDescription: true,
          ResourceImage: true,
          ModifiedValue: true,
        },
      }
      const button = mount(SkillButton, {
        props: { skill: { ...skill, baseId: skillId as SkillMessage['baseId'] } },
        global,
      })
      const dex = mount(RelatedMarks, { props: { skillId }, global })
      for (const wrapper of [button, dex]) {
        expect(wrapper.text()).toMatch(/蒸馏水.*添加/)
        expect(wrapper.text()).toMatch(/水蒸气.*消耗/)
        wrapper.unmount()
      }
    },
  )
})
for (const category of [Category.Physical, Category.Climax]) {
  describe(`${category} skill controls`, () => {
    it('retains all decision information and emits the original skill ID', async () => {
      const wrapper = mount(SkillButton, {
        props: { skill: { ...skill, category } },
        global: {
          stubs: {
            ContentDescription: { props: ['fallback'], template: '<div>{{ fallback }}</div>' },
            Tooltip: { template: '<div><slot name="trigger" /><slot /></div>' },
            ModifiedValue: { props: ['value'], template: '<span>{{ value }}</span>' },
          },
        },
      })
      const button = wrapper.get('[data-testid="skill-button"]')
      expect(button.text()).toContain('测试技能')
      expect(button.text()).toContain(category === Category.Climax ? '必杀' : '物理')
      expect(button.text()).toContain('威力')
      expect(button.text()).toContain('怒气')
      for (const value of ['125', '30']) expect(button.text()).toContain(value)
      expect(button.text()).not.toContain('命中')
      expect(button.text()).not.toContain('95')
      expect(wrapper.text()).toContain('命中')
      expect(wrapper.text()).toContain('95')
      expect(wrapper.text()).toContain('测试说明')
      expect(button.attributes('aria-label')).toContain('命中 95')
      expect(wrapper.find('.battle-skill__emblem').exists()).toBe(category === Category.Climax)
      expect(wrapper.findAll('.battle-skill__particle')).toHaveLength(category === Category.Climax ? 8 : 0)
      await button.trigger('click')
      expect(wrapper.emitted('click')).toEqual([['test']])
      await wrapper.setProps({ disabled: true })
      expect(button.attributes('disabled')).toBeDefined()
      expect(wrapper.find('.battle-skill__emblem').exists()).toBe(category === Category.Climax)
      expect(wrapper.get('.battle-skill__info').attributes('disabled')).toBeUndefined()
      expect(wrapper.findAll('.battle-skill__particle')).toHaveLength(0)
      await button.trigger('click')
      expect(wrapper.emitted('click')).toHaveLength(1)
    })
  })
}

it('gates combined switch and cast buttons by the projected rage of the selected pet', async () => {
  const climax = { ...skill, category: Category.Climax, rage: 100 }
  const cheap = { ...skill, id: 'cheap' as SkillMessage['id'], rage: 20 }
  const dock = mount(BattleCommandDock, {
    props: {
      panel: 'skills',
      switchPreview: { name: '替补', rage: 80 },
      skills: [climax, cheap],
      pets: [],
      waiting: false,
      spectator: false,
      training: false,
      canWait: false,
      canSurrender: true,
      skillAvailable: () => true,
      petSelectable: () => false,
      modifier: () => undefined,
      effectiveness: () => 1,
    },
    global: {
      plugins: [createPinia()],
      stubs: {
        BattleLogPanel: true,
        ContentDescription: true,
        Tooltip: { template: '<div><slot name="trigger" /></div>' },
        ModifiedValue: true,
      },
    },
  })
  const ultimate = dock.get('[data-skill-id="test"]')
  const ordinary = dock.get('[data-skill-id="cheap"]')
  expect(ultimate.attributes('disabled')).toBeDefined()
  expect(ultimate.find('.battle-skill__particles').exists()).toBe(false)
  await ultimate.trigger('click')
  expect(dock.emitted('skill')).toBeUndefined()
  await ordinary.trigger('click')
  expect(dock.emitted('skill')).toEqual([['cheap']])

  await dock.setProps({ skills: [{ ...climax, rage: 80 }, cheap] })
  expect(ultimate.attributes('disabled')).toBeUndefined()
  expect(ultimate.find('.battle-skill__particles').exists()).toBe(true)
  await dock.setProps({ switchPreview: { name: '替补', rage: 0 } })
  expect(ordinary.attributes('disabled')).toBeDefined()
  await dock.setProps({ switchPreview: undefined })
  expect(ordinary.attributes('disabled')).toBeUndefined()
  dock.unmount()
})
