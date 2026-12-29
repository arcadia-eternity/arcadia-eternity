import { Category } from '@arcadia-eternity/const'
import { standardRewards, type Run } from '@arcadia-eternity/expedition'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CaptureDock from '../CaptureDock.vue'
import JourneyTeam from '../JourneyTeam.vue'
import ExpeditionParty from '../ExpeditionParty.vue'

vi.mock('@arcadia-eternity/expedition', async importOriginal => ({
  ...(await importOriginal<typeof import('@arcadia-eternity/expedition')>()),
  openingMember: () => undefined,
  learnable: () => ['new', 'ultimate', 'extra'],
  skillTrials: () => [{ skill: 'hidden', hint: '同一战依次使用伊特领域 → 风之领域后击倒对手 · 1/3' }],
}))
vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({
    getMark: (id: string) => ({ id }),
    getNature: () => ({ multipliers: { atk: 1.1, def: 0.9, spe: 1 } }),
    getSpecies: () => undefined,
  }),
}))
vi.mock('@/utils/teamBuildComparison', () => ({
  buildStatSteps: () => ({ atk: { total: 110 }, def: { total: 90 }, spe: { total: 80 } }),
  statList: ['atk', 'def', 'spe'],
}))
vi.mock('@/i18n/environment', () => ({ gameplayName: () => '' }))

function prepare(initialMove?: string, modifiers: Run['modifiers'] = { relics: {} }) {
  const team = ['a', 'b'].map(id => ({ id, species: id, skills: ['old', 'locked'], gems: {}, ivs: {}, evs: {} }))
  Object.assign(team[0], { ability: 'water', emblem: 'wave' })
  return mount(JourneyTeam, {
    global: {
      stubs: {
        ExpeditionSelection: { template: '<div><slot/></div>' },
        MarkIcon: true,
        Tooltip: { template: '<div><slot name="trigger" /></div>' },
        ContentDescription: { props: ['fallback'], template: '<div>{{ fallback }}</div>' },
        ExpeditionSkill: true,
        ExpeditionMemberHeader: true,
        PartnerArt: true,
        ExpeditionParty: true,
        ItemIcon: true,
      },
    },
    props: {
      initialMove,
      current: { profile: {}, run: { team, lead: 'a', wins: 24, modifiers } },
      content: {
        index: { getSkill: (id: string) => ({ category: id === 'ultimate' ? Category.Climax : 'normal' }) },
        companions: { hint: () => '' },
        rewards: standardRewards,
      },
      road: {
        actions: { canExecute: () => true },
        lead: () => ({}),
        moveOptions: (_: unknown, s: string) => ({ equip: s !== 'new', replace: s === 'new' ? ['old'] : [] }),
        replaceNewMove: (...args: string[]) => args,
        equip: (...args: string[]) => args,
      },
    } as unknown as InstanceType<typeof JourneyTeam>['$props'],
  })
}
describe('journey team', () => {
  it('keeps the shared relic stacks and effects visible when inspecting another member', async () => {
    const view = prepare(undefined, {
      relics: { battery: 2, hourglass: 1 },
      hourglass: { since: 23 },
      'potion.rage': 3,
    })
    await view
      .findAll('nav button')
      .find(button => button.text() === '宝石与遗物')!
      .trigger('click')
    const relics = () => view.get('[aria-label="队伍遗物"]')
    expect(relics().text()).toContain('怒气电池 × 2')
    expect(relics().text()).toContain('开场怒气 +15')
    expect(relics().text()).toContain('本区免费重抽 1 次')
    expect(relics().text()).not.toContain('高级怒气药剂')
    view.getComponent(ExpeditionParty).vm.$emit('select', 'b')
    await view.vm.$nextTick()
    expect(relics().text()).toContain('怒气电池 × 2')
    view.unmount()
  })
  it('uses the selected battle format when showing starters in preparation and move replacement', async () => {
    for (const move of [undefined, 'new']) {
      const view = prepare(move)
      expect(view.getComponent(ExpeditionParty).props('doubles')).toBe(false)
      await view.setProps({ doubles: true })
      expect(view.getComponent(ExpeditionParty).props('doubles')).toBe(true)
      view.unmount()
    }
  })
  it('shows both effects inline and clears them when switching to a member without marks', async () => {
    const i18n = (await import('i18next')).default
    const translate = vi.spyOn(i18n, 't').mockImplementation((...args) => String(args[0]))
    try {
      const wrapper = prepare()
      const traits = wrapper.get('.profile .traits')
      expect(traits.text()).toContain('water.description')
      expect(traits.text()).toContain('wave.description')
      wrapper.getComponent(ExpeditionParty).vm.$emit('select', 'b')
      await wrapper.vm.$nextTick()
      expect(traits.text()).toBe('纹章 无')
    } finally {
      translate.mockRestore()
    }
  })
  it('marks nature changes on final stats and shows their percentages', () => {
    const table = prepare().get('table')
    expect(table.findAll('.boost').map(cell => cell.text())).toEqual(['110↑', '+10%'])
    expect(table.findAll('.penalty').map(cell => cell.text())).toEqual(['90↓', '-10%'])
    expect(table.get('tbody tr td:last-child').text()).toBe('80')
  })
  it('shows the trial and progress inside preparation', () => {
    expect(prepare().get('[aria-label="隐藏技能学习方式"]').text()).toContain('伊特领域 → 风之领域后击倒对手 · 1/3')
  })
  it('only equips a climax move in the dedicated slot', async () => {
    const wrapper = prepare()
    await wrapper.get('button.critical').trigger('click')
    const candidates = wrapper.findAll('.candidates button')
    expect(candidates.map(c => c.element.hasAttribute('disabled'))).toEqual([true, false, true])
    await candidates[1].trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['a', 'ultimate']]])
  })
  it.each([true, false])('pairs compatible moves in either order, slot first %s', async slotFirst => {
    const wrapper = prepare()
    expect(wrapper.findAll('.slot:not(.critical)')).toHaveLength(4)
    expect(wrapper.findAll('.slot.critical.empty')).toHaveLength(1)
    const slot = wrapper.get('button.equipped-move')
    const move = wrapper.get('.candidates button')
    await (slotFirst ? slot : move).trigger('click')
    expect(wrapper.emitted('act')).toBeUndefined()
    await (slotFirst ? move : slot).trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['a', 'new', 'old']]])
  })
  it('clears selection on member change and fills an empty slot', async () => {
    const wrapper = prepare()
    await wrapper.get('button.equipped-move').trigger('click')
    wrapper.getComponent(ExpeditionParty).vm.$emit('select', 'b')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('button.equipped-move').attributes('aria-pressed')).toBe('false')
    await wrapper.get('button.empty:not(.critical)').trigger('click')
    expect(wrapper.get('.candidates button').attributes()).toHaveProperty('disabled')
    await wrapper.get('.candidates button:last-child').trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['b', 'extra']]])
  })
})

it('locks the learner and waits for confirmation before replacing a move', async () => {
  const wrapper = prepare('new')
  expect(wrapper.getComponent(ExpeditionParty).props('disabled')).toBe(true)
  expect(wrapper.get('.candidates button').attributes('aria-pressed')).toBe('true')
  await wrapper.get('button.equipped-move').trigger('click')
  expect(wrapper.emitted('act')).toBeUndefined()
  await wrapper.get('.confirm button').trigger('click')
  expect(wrapper.emitted('act')).toEqual([[['a', 'new', 'old']]])
})
it.each([false, true])('compares recruits before replacement, event gift %s', async gift => {
  const team = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    name: 'pet' + i,
    species: 'p',
    skills: ['old'],
    hp: 1,
  }))
  const wrapper = mount(CaptureDock, {
    global: {
      stubs: {
        PetIcon: true,
        ExpeditionSelection: { template: '<div><slot/><slot name="actions"/></div>' },
        ExpeditionSkill: true,
        ExpeditionMemberHeader: true,
        PartnerArt: true,
        ExpeditionParty: true,
      },
    },
    props: {
      content: { index: { getSkill: () => ({ category: 'normal' }) } },
      busy: false,
      run: {
        team,
        lead: '0',
        phase: {
          kind: 'recruit',
          attempt: 0,
          gift: gift ? { region: 'grass', location: 'salad' } : undefined,
          target: { ...team[0], id: 'incoming', name: 'new' },
        },
      },
    } as unknown as InstanceType<typeof CaptureDock>['$props'],
  })
  expect(wrapper.get('h2').text()).toBe(gift ? '新伙伴' : '邀战胜利')
  await wrapper.get('.actions button').trigger('click')
  const party = wrapper.getComponent(ExpeditionParty)
  expect(party.props('selected')).toBe('')
  party.vm.$emit('select', '5')
  await wrapper.vm.$nextTick()
  expect(wrapper.findAll('.slots')).toHaveLength(2)
  expect(wrapper.emitted('recruit')).toBeUndefined()
  await wrapper
    .findAll('button')
    .find(b => b.text().includes('换下 pet5'))!
    .trigger('click')
  expect(wrapper.emitted('recruit')).toEqual([['5']])
})
